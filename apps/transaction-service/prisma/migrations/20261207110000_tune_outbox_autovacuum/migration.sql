-- outbox_events is a queue: every row is inserted, published and deleted within seconds, so it
-- is mostly dead tuples. With the default (vacuum after 20% of the table changes) a small,
-- busy queue is vacuumed too late. Vacuum it after a fixed number of dead rows instead.
ALTER TABLE "outbox_events" SET (
  autovacuum_vacuum_scale_factor = 0,
  autovacuum_vacuum_threshold = 1000
);
