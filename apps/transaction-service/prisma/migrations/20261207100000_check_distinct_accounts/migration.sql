-- A transfer from an account to itself moves no money. The API already rejects it (domain
-- rule); this constraint keeps the rule true for any writer of the table.
ALTER TABLE "transactions"
  ADD CONSTRAINT "transactions_distinct_accounts_check"
  CHECK ("account_external_id_debit" <> "account_external_id_credit");
