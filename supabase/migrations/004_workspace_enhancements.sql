-- Additive migration: add chat pinning & global workspace config without touching existing data
alter table public.app_chats
  add column if not exists is_pinned boolean not null default false;

create table if not exists public.app_config (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;

