-- Non-destructive incremental migration: adds daily prompt quota without touching existing data.
-- Safe to run on a live database with existing users, chats, memories, and settings.

alter table public.app_users
  add column if not exists daily_limit integer not null default 50;

create table if not exists public.app_daily_usage (
  user_id uuid not null references public.app_users(id) on delete cascade,
  usage_date text not null,
  prompt_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

alter table public.app_daily_usage enable row level security;

