-- Run this SQL in your Supabase Project -> SQL Editor

create extension if not exists pgcrypto;

-- 1. Tenants / User Access Tokens
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  token_hash text not null unique,
  token_preview text not null,
  is_active boolean not null default true,
  daily_limit integer not null default 50,
  storage_limit_mb integer not null default 100,
  single_session boolean not null default true,
  session_version integer not null default 1,
  expires_at timestamptz null,
  created_at timestamptz not null default now(),
  last_login_at timestamptz null
);

alter table public.app_users
  add column if not exists daily_limit integer not null default 50;

alter table public.app_users
  add column if not exists storage_limit_mb integer not null default 100;

alter table public.app_users
  add column if not exists single_session boolean not null default true;

alter table public.app_users
  add column if not exists session_version integer not null default 1;

create index if not exists idx_app_users_token_hash on public.app_users (token_hash);

-- 2. Daily Prompt Usage Tracking
create table if not exists public.app_daily_usage (
  user_id uuid not null references public.app_users(id) on delete cascade,
  usage_date text not null,
  prompt_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

-- 3. Conversations
create table if not exists public.app_chats (
  id text primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  title text not null default 'New chat',
  provider text not null default '',
  model text not null default '',
  messages jsonb not null default '[]'::jsonb,
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.app_chats
  add column if not exists is_pinned boolean not null default false;

create index if not exists idx_app_chats_user_updated on public.app_chats (user_id, updated_at desc);

-- 6. Global Workspace Configuration (Broadcast, Admin Contact)
create table if not exists public.app_config (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;

-- 4. Long-Term Cross-Chat Memories
create table if not exists public.app_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  fact text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_app_memories_user_created on public.app_memories (user_id, created_at desc);

-- 5. User Preferences
create table if not exists public.app_settings (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  language text not null default 'auto',
  memory_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Enable RLS so anon/public client keys cannot read/write these tables directly.
alter table public.app_users enable row level security;
alter table public.app_daily_usage enable row level security;
alter table public.app_chats enable row level security;
alter table public.app_memories enable row level security;
alter table public.app_settings enable row level security;
