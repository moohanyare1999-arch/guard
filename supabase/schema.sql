-- =============================================================================
-- HOTEL SECURITY COMMAND — Supabase / PostgreSQL schema with Row Level Security
-- Run this once in Supabase → SQL Editor (or psql against DATABASE_URL).
--
-- The application server connects with a privileged role and enforces the same
-- rules in code; these policies additionally protect the data if you ever query
-- Supabase directly with the anon/authenticated keys from the browser.
--
-- Mapping: Supabase Auth user id  ->  public.users.id
-- =============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- core tables
create table if not exists public.users (
  id            text primary key,
  staff_id      text unique,
  full_name     text not null,
  email         text unique,
  mobile        text unique,
  role          text not null default 'guard'
                check (role in ('admin','manager','guard','cctv')),
  shift         text,
  post          text,
  password_hash text,
  status        text not null default 'active' check (status in ('active','disabled')),
  must_change_password boolean not null default false,
  last_login_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.sessions (
  token_hash text primary key,
  user_id    text not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists public.attendance (
  id            text primary key,
  user_id       text not null references public.users(id) on delete cascade,
  work_date     date not null,
  shift         text,
  check_in_at   timestamptz not null,
  check_out_at  timestamptz,
  duty_minutes  integer,
  status        text not null default 'on_duty' check (status in ('on_duty','completed')),
  check_in_ip   text,
  check_out_ip  text,
  created_at    timestamptz not null default now()
);
create index if not exists attendance_user_date_idx on public.attendance (user_id, work_date);
create unique index if not exists attendance_open_shift_idx
  on public.attendance (user_id) where check_out_at is null;

create table if not exists public.photos (
  id         text primary key,
  owner_id   text not null references public.users(id) on delete cascade,
  file_name  text,
  mime       text not null,
  size       integer not null,
  data       text not null,          -- base64 payload
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id            text primary key,
  user_id       text not null references public.users(id) on delete cascade,
  report_date   date not null,
  shift         text not null,
  category      text not null,
  title         text not null,
  details       text not null,
  priority      text not null default 'normal',
  status        text not null default 'submitted'
                check (status in ('submitted','reviewed','action_required','closed')),
  photo_id      text references public.photos(id) on delete set null,
  review_note   text,
  reviewed_by   text references public.users(id) on delete set null,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists reports_user_idx on public.reports (user_id, report_date desc);

create table if not exists public.cctv_requests (
  id            text primary key,
  user_id       text not null references public.users(id) on delete cascade,
  location      text not null,
  description   text not null,
  request_date  date not null,
  request_time  text,
  priority      text not null default 'normal',
  status        text not null default 'pending'
                check (status in ('pending','acknowledged','in_progress','completed','rejected')),
  photo_id      text references public.photos(id) on delete set null,
  response      text,
  responded_by  text references public.users(id) on delete set null,
  responded_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists cctv_status_idx on public.cctv_requests (status, created_at desc);

create table if not exists public.threads (
  thread_key text primary key,
  type       text not null check (type in ('department','direct')),
  title      text,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id         text primary key,
  thread_key text not null references public.threads(thread_key) on delete cascade,
  sender_id  text not null references public.users(id) on delete cascade,
  body       text not null,
  kind       text not null default 'message' check (kind in ('message','announcement')),
  photo_id   text references public.photos(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists messages_thread_idx on public.messages (thread_key, created_at);

create table if not exists public.message_reads (
  thread_key text not null,
  user_id    text not null references public.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (thread_key, user_id)
);

create table if not exists public.notifications (
  id         text primary key,
  user_id    text not null references public.users(id) on delete cascade,
  type       text not null,
  title      text not null,
  body       text,
  link       text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id         text primary key,
  actor_id   text references public.users(id) on delete set null,
  actor_name text,
  action     text not null,
  entity     text,
  detail     text,
  ip         text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------ helper function
-- SECURITY DEFINER avoids recursive RLS evaluation on public.users.
create or replace function public.current_role_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role from public.users where id = auth.uid()::text), 'anon');
$$;

create or replace function public.is_command()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_role_name() in ('admin','manager');
$$;

-- ----------------------------------------------------------------------- RLS
alter table public.users           enable row level security;
alter table public.sessions        enable row level security;
alter table public.attendance      enable row level security;
alter table public.photos          enable row level security;
alter table public.reports         enable row level security;
alter table public.cctv_requests   enable row level security;
alter table public.threads         enable row level security;
alter table public.messages        enable row level security;
alter table public.message_reads   enable row level security;
alter table public.notifications   enable row level security;
alter table public.audit_log       enable row level security;

-- users: guards see only themselves; command sees everyone. Only admins write.
drop policy if exists users_select_self_or_command on public.users;
create policy users_select_self_or_command on public.users
  for select using (id = auth.uid()::text or public.is_command());

drop policy if exists users_admin_write on public.users;
create policy users_admin_write on public.users
  for all using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

-- sessions are server-only
drop policy if exists sessions_server_only on public.sessions;
create policy sessions_server_only on public.sessions
  for all using (false) with check (false);

-- attendance: own rows only; command reads all. No client updates at all, so a
-- guard can never rewrite check-in / check-out timestamps.
drop policy if exists attendance_select_own_or_command on public.attendance;
create policy attendance_select_own_or_command on public.attendance
  for select using (user_id = auth.uid()::text or public.is_command());

drop policy if exists attendance_insert_own on public.attendance;
create policy attendance_insert_own on public.attendance
  for insert with check (user_id = auth.uid()::text);

drop policy if exists attendance_no_client_update on public.attendance;
create policy attendance_no_client_update on public.attendance
  for update using (public.is_command()) with check (public.is_command());

-- photos: owner or command
drop policy if exists photos_owner_or_command on public.photos;
create policy photos_owner_or_command on public.photos
  for select using (owner_id = auth.uid()::text or public.is_command());

drop policy if exists photos_insert_own on public.photos;
create policy photos_insert_own on public.photos
  for insert with check (owner_id = auth.uid()::text);

-- reports: own rows only; command reads all and reviews
drop policy if exists reports_select_own_or_command on public.reports;
create policy reports_select_own_or_command on public.reports
  for select using (user_id = auth.uid()::text or public.is_command());

drop policy if exists reports_insert_own on public.reports;
create policy reports_insert_own on public.reports
  for insert with check (user_id = auth.uid()::text);

drop policy if exists reports_review_command on public.reports;
create policy reports_review_command on public.reports
  for update using (public.is_command()) with check (public.is_command());

-- CCTV requests: own rows; command and CCTV staff read all and respond
drop policy if exists cctv_select_own_or_authorized on public.cctv_requests;
create policy cctv_select_own_or_authorized on public.cctv_requests
  for select using (
    user_id = auth.uid()::text
    or public.is_command()
    or public.current_role_name() = 'cctv'
  );

drop policy if exists cctv_insert_own on public.cctv_requests;
create policy cctv_insert_own on public.cctv_requests
  for insert with check (user_id = auth.uid()::text);

drop policy if exists cctv_respond_authorized on public.cctv_requests;
create policy cctv_respond_authorized on public.cctv_requests
  for update using (public.is_command() or public.current_role_name() = 'cctv')
  with check (public.is_command() or public.current_role_name() = 'cctv');

-- threads: department thread is shared; direct threads are private to members
drop policy if exists threads_read on public.threads;
create policy threads_read on public.threads
  for select using (
    type = 'department'
    or public.is_command()
    or thread_key like ('direct:%' || auth.uid()::text || '%')
  );

-- messages: department thread for everyone, direct threads for members only
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages
  for select using (
    thread_key = 'department'
    or public.is_command()
    or thread_key like ('direct:%' || auth.uid()::text || '%')
  );

drop policy if exists messages_insert_self on public.messages;
create policy messages_insert_self on public.messages
  for insert with check (
    sender_id = auth.uid()::text
    and (
      thread_key = 'department'
      or public.is_command()
      or thread_key like ('direct:%' || auth.uid()::text || '%')
    )
  );

-- read receipts: own only
drop policy if exists reads_own on public.message_reads;
create policy reads_own on public.message_reads
  for all using (user_id = auth.uid()::text) with check (user_id = auth.uid()::text);

-- notifications: own only
drop policy if exists notifications_own on public.notifications;
create policy notifications_own on public.notifications
  for all using (user_id = auth.uid()::text) with check (user_id = auth.uid()::text);

-- audit log: command reads, nobody writes from the client
drop policy if exists audit_read_command on public.audit_log;
create policy audit_read_command on public.audit_log
  for select using (public.is_command());

-- ------------------------------------------------------------- seed the chat
insert into public.threads (thread_key, type, title)
values ('department', 'department', 'Department Operations')
on conflict (thread_key) do nothing;
