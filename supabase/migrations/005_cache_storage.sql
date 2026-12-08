-- Additive migration: per-user browser Cache Storage quota (MB) without touching existing data
alter table public.app_users
  add column if not exists storage_limit_mb integer not null default 100;
