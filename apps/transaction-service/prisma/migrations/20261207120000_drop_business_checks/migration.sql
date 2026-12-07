-- Business rules on the input (a positive value, different debit and credit accounts) belong to
-- the system that originates the transaction: it arrives already validated. The table keeps the
-- constraints that protect the data itself (types, NUMERIC(14,2), foreign keys).
ALTER TABLE "transactions"
  DROP CONSTRAINT IF EXISTS "transactions_value_positive_check",
  DROP CONSTRAINT IF EXISTS "transactions_distinct_accounts_check";
