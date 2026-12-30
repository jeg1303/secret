-- =============================================================================
-- Naanga Naalu Peru – Supabase schema
-- Run this in: Supabase Dashboard → SQL Editor → New Query → Run
-- =============================================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- =============================================================================
-- USERS
-- =============================================================================
create table if not exists public.users (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null unique,          -- public ID, e.g. nnp_abc123...
  name        text not null check (char_length(name) <= 80),
  email       text not null unique,
  password    text not null,                 -- bcrypt hash
  bio         text not null default '' check (char_length(bio) <= 160),
  avatar      text not null default '',
  is_online   boolean not null default false,
  last_seen   timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists users_user_id_idx on public.users (user_id);
create index if not exists users_email_idx   on public.users (email);

-- =============================================================================
-- FRIEND REQUESTS
-- =============================================================================
create table if not exists public.friend_requests (
  id          uuid primary key default gen_random_uuid(),
  from_id     uuid not null references public.users(id) on delete cascade,
  to_id       uuid not null references public.users(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (from_id, to_id)
);

create index if not exists fr_from_idx on public.friend_requests (from_id);
create index if not exists fr_to_idx   on public.friend_requests (to_id);

-- =============================================================================
-- FRIENDSHIPS
-- =============================================================================
create table if not exists public.friendships (
  id          uuid primary key default gen_random_uuid(),
  user_a      uuid not null references public.users(id) on delete cascade,
  user_b      uuid not null references public.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (user_a, user_b),
  check (user_a < user_b)         -- canonical ordering prevents duplicates
);

create index if not exists fs_user_a_idx on public.friendships (user_a);
create index if not exists fs_user_b_idx on public.friendships (user_b);

-- =============================================================================
-- CONVERSATIONS  (1-to-1 only)
-- =============================================================================
create table if not exists public.conversations (
  id               uuid primary key default gen_random_uuid(),
  participant_a    uuid not null references public.users(id) on delete cascade,
  participant_b    uuid not null references public.users(id) on delete cascade,
  last_message_id  uuid,                     -- filled in after first message
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (participant_a, participant_b),
  check (participant_a < participant_b)
);

create index if not exists conv_a_idx on public.conversations (participant_a);
create index if not exists conv_b_idx on public.conversations (participant_b);

-- =============================================================================
-- GROUPS
-- =============================================================================
create table if not exists public.groups (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(name) <= 80),
  avatar           text not null default '',
  description      text not null default '' check (char_length(description) <= 300),
  created_by       uuid not null references public.users(id) on delete set null,
  last_message_id  uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- =============================================================================
-- GROUP MEMBERS
-- =============================================================================
create table if not exists public.group_members (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups(id) on delete cascade,
  user_id     uuid not null references public.users(id) on delete cascade,
  role        text not null default 'member' check (role in ('admin','member')),
  created_at  timestamptz not null default now(),
  unique (group_id, user_id)
);

create index if not exists gm_group_idx on public.group_members (group_id);
create index if not exists gm_user_idx  on public.group_members (user_id);

-- =============================================================================
-- MESSAGES  (shared by 1-to-1 and group chats)
-- =============================================================================
create table if not exists public.messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null,            -- conversations.id or groups.id
  conv_type        text not null check (conv_type in ('conversation','group')),
  sender_id        uuid not null references public.users(id) on delete set null,
  content          text not null default '',
  type             text not null default 'text' check (type in ('text','image','file')),
  file_url         text not null default '',
  file_name        text not null default '',
  reply_to_id      uuid references public.messages(id) on delete set null,
  reactions        jsonb not null default '[]',   -- [{emoji,user_id}]
  status           text not null default 'sent' check (status in ('sent','delivered','seen')),
  edited           boolean not null default false,
  deleted          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists msg_conv_idx on public.messages (conversation_id, created_at desc);
create index if not exists msg_sender_idx on public.messages (sender_id);

-- =============================================================================
-- ROW LEVEL SECURITY
-- All reads/writes go through the service-role key on the backend, so we
-- disable RLS here. Enable it if you ever expose Supabase directly to clients.
-- =============================================================================
alter table public.users            disable row level security;
alter table public.friend_requests  disable row level security;
alter table public.friendships      disable row level security;
alter table public.conversations    disable row level security;
alter table public.messages         disable row level security;
alter table public.groups           disable row level security;
alter table public.group_members    disable row level security;

-- =============================================================================
-- updated_at trigger helper
-- =============================================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace trigger users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

create or replace trigger friend_requests_updated_at
  before update on public.friend_requests
  for each row execute function public.set_updated_at();

create or replace trigger conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

create or replace trigger groups_updated_at
  before update on public.groups
  for each row execute function public.set_updated_at();

create or replace trigger messages_updated_at
  before update on public.messages
  for each row execute function public.set_updated_at();
