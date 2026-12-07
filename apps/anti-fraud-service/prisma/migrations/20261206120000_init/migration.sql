-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "fraud_decisions" (
    "transaction_external_id" UUID NOT NULL,
    "decision" VARCHAR(10) NOT NULL,
    "reasons" JSONB NOT NULL DEFAULT '[]',
    "rules_version" VARCHAR(20) NOT NULL,
    "evaluated_payload" JSONB NOT NULL,
    "decided_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fraud_decisions_pkey" PRIMARY KEY ("transaction_external_id")
);


-- ---------------------------------------------------------------------------
-- Added by hand (not expressible in schema.prisma)
-- ---------------------------------------------------------------------------

-- A decision is an internal, closed set of verdicts that drive behavior in code,
-- so it is constrained with a CHECK instead of a catalog table.
ALTER TABLE "fraud_decisions" ADD CONSTRAINT "fraud_decisions_decision_check" CHECK ("decision" IN ('approved', 'rejected'));
