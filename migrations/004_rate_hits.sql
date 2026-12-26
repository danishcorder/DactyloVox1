-- Shared rate-limit / budget counters (fixed windows). Survive across serverless instances. No personal data:
-- `key` is a client IP only for abuse limits and is deleted after 2 days (purged with expired rooms and by the daily cron).
create table if not exists rate_hits(
  bucket text not null, key text not null, win bigint not null, n integer not null default 0,
  at timestamptz not null default now(), primary key (bucket, key, win));
create index if not exists rate_hits_at on rate_hits(at);
