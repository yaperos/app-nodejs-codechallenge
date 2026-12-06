CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  "transactionExternalId" uuid NOT NULL,
  "accountExternalIdDebit" uuid NOT NULL,
  "accountExternalIdCredit" uuid NOT NULL,
  "transferTypeId" integer NOT NULL,
  "transactionTypeName" varchar(50) NOT NULL DEFAULT 'transfer',
  value numeric(12, 2) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'pending',
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE transactions
  ALTER COLUMN status TYPE varchar(16) USING status::text;

CREATE UNIQUE INDEX IF NOT EXISTS "IDX_transactions_external_id"
  ON transactions ("transactionExternalId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'CHK_transactions_status'
  ) THEN
    ALTER TABLE transactions
      ADD CONSTRAINT "CHK_transactions_status"
      CHECK (status IN ('pending', 'approved', 'rejected'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS outbox_events (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  topic varchar(100) NOT NULL,
  "messageKey" varchar(100) NOT NULL,
  payload jsonb NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "publishedAt" timestamptz NULL
);

CREATE INDEX IF NOT EXISTS "IDX_outbox_pending_created"
  ON outbox_events ("createdAt")
  WHERE "publishedAt" IS NULL;
