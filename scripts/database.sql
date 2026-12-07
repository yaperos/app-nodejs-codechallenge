-- transaction-service schema (PostgreSQL 14+)
-- It can be run more than once.

BEGIN;

-- Catalogs. The ids are fixed because the service uses them directly.

CREATE TABLE IF NOT EXISTS transaction_types (
  id          smallint     NOT NULL,
  name        varchar(50)  NOT NULL,
  created_at  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_transaction_types      PRIMARY KEY (id),
  CONSTRAINT uq_transaction_types_name UNIQUE (name)
);

CREATE TABLE IF NOT EXISTS transaction_statuses (
  id          smallint     NOT NULL,
  name        varchar(20)  NOT NULL,
  created_at  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_transaction_statuses      PRIMARY KEY (id),
  CONSTRAINT uq_transaction_statuses_name UNIQUE (name)
);

COMMENT ON TABLE transaction_types IS 'Transfer types accepted by POST /transactions (tranferTypeId).';
COMMENT ON TABLE transaction_statuses IS 'Transaction lifecycle: pending until the anti-fraud result arrives, then approved or rejected.';

-- Transactions
-- transaction_status_id has no index so the status update can be a HOT update
-- (fillfactor 90 leaves free space in each page).

CREATE TABLE IF NOT EXISTS transactions (
  id                          bigint         GENERATED ALWAYS AS IDENTITY,
  transaction_external_id     uuid           NOT NULL,
  account_external_id_debit   uuid           NOT NULL,
  account_external_id_credit  uuid           NOT NULL,
  transaction_type_id         smallint       NOT NULL,
  transaction_status_id       smallint       NOT NULL DEFAULT 1,
  value                       numeric(14,2)  NOT NULL,
  created_at                  timestamptz    NOT NULL DEFAULT now(),
  updated_at                  timestamptz    NOT NULL DEFAULT now(),
  CONSTRAINT pk_transactions                  PRIMARY KEY (id),
  CONSTRAINT uq_transactions_external_id      UNIQUE (transaction_external_id),
  CONSTRAINT fk_transactions_type             FOREIGN KEY (transaction_type_id)   REFERENCES transaction_types (id),
  CONSTRAINT fk_transactions_status           FOREIGN KEY (transaction_status_id) REFERENCES transaction_statuses (id),
  CONSTRAINT chk_transactions_value_positive  CHECK (value > 0),
  CONSTRAINT chk_transactions_accounts_differ CHECK (account_external_id_debit <> account_external_id_credit)
) WITH (fillfactor = 90);

COMMENT ON TABLE transactions IS 'Financial transactions; one row per POST /transactions.';
COMMENT ON COLUMN transactions.id IS 'Internal key, never exposed by the API.';
COMMENT ON COLUMN transactions.transaction_external_id IS 'Public id (UUID v7) returned by the API and used as the Kafka message key.';
COMMENT ON COLUMN transactions.value IS 'Amount with up to 2 decimals.';

-- Sets updated_at when an UPDATE doesn't change it (for example a manual update).
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_transactions_updated_at
  BEFORE UPDATE ON transactions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Status history (pending -> approved | rejected)
-- source_event_id is unique so the same Kafka event is not applied twice.

CREATE TABLE IF NOT EXISTS transaction_status_history (
  id               bigint        GENERATED ALWAYS AS IDENTITY,
  transaction_id   bigint        NOT NULL,
  from_status_id   smallint      NOT NULL,
  to_status_id     smallint      NOT NULL,
  reason           varchar(255)  NULL,
  source_event_id  uuid          NOT NULL,
  changed_at       timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_transaction_status_history PRIMARY KEY (id),
  CONSTRAINT fk_tsh_transaction  FOREIGN KEY (transaction_id) REFERENCES transactions (id),
  CONSTRAINT fk_tsh_from_status  FOREIGN KEY (from_status_id) REFERENCES transaction_statuses (id),
  CONSTRAINT fk_tsh_to_status    FOREIGN KEY (to_status_id)   REFERENCES transaction_statuses (id),
  CONSTRAINT uq_tsh_source_event UNIQUE (source_event_id)
);

CREATE INDEX IF NOT EXISTS ix_tsh_transaction_id ON transaction_status_history (transaction_id);

COMMENT ON TABLE transaction_status_history IS 'Audit trail of status transitions, one row per applied anti-fraud result.';
COMMENT ON COLUMN transaction_status_history.reason IS 'Why the anti-fraud service rejected the transaction; empty for approvals.';
COMMENT ON COLUMN transaction_status_history.source_event_id IS 'eventId of the transaction.validated message that caused the change.';

-- Catalog data

INSERT INTO transaction_types (id, name) VALUES
  (1, 'IMMEDIATE'),
  (2, 'DEFERRED')
ON CONFLICT (id) DO NOTHING;

INSERT INTO transaction_statuses (id, name) VALUES
  (1, 'pending'),
  (2, 'approved'),
  (3, 'rejected')
ON CONFLICT (id) DO NOTHING;

COMMIT;
