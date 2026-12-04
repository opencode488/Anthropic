-- Additive migration: add anti-sharing session control columns without touching existing data
alter table public.app_users
  add column if not exists single_session boolean not null default true;

alter table public.app_users
  add column if not exists session_version integer not null default 1;

