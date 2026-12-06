-- The relay reads the outbox ordered by id, and ids grow with created_at: Postgres walks the
-- primary key and stops once the batch is full. Measured with EXPLAIN ANALYZE, the created_at
-- index was not used for a 100,000-row backlog, made the normal-load query slower (7.9 ms vs
-- 2.7 ms) and added ~17% to the cost of every outbox insert.

-- DropIndex
DROP INDEX "outbox_events_created_at_idx";
