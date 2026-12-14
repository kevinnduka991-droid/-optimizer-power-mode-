-- Battery Optimisation App - schema v7
-- Apply with: supabase db push  (or paste into the SQL editor)
--
-- Privacy shape: devices, sessions, battery readings, count-only diagnostics.
-- Allowed app package names are NEVER stored here; sessions keep a count.

create extension if not exists pgcrypto;

do $$
begin
    if not exists (select 1 from pg_type where typname = 'session_status') then
        create type public.session_status as enum ('active', 'completed', 'abandoned');
    end if;
end
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    display_name text check (char_length(display_name) <= 60),
    created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- devices
-- One row per app install, owned by the anonymous auth user.
-- ---------------------------------------------------------------------------
create table if not exists public.devices (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references auth.users(id) on delete cascade,
    installation_id text not null check (
        char_length(installation_id) between 8 and 100
    ),
    platform text not null default 'android'
        check (platform in ('android', 'ios', 'unknown')),
    brand text check (char_length(brand) <= 80),
    model text check (char_length(model) <= 80),
    os_version text check (char_length(os_version) <= 40),
    first_seen timestamptz not null default now(),
    last_seen timestamptz not null default now(),
    unique (owner_id, installation_id)
);

create index if not exists devices_owner_idx on public.devices(owner_id);

-- ---------------------------------------------------------------------------
-- sessions
-- ---------------------------------------------------------------------------
create table if not exists public.sessions (
    id uuid primary key,
    device_id uuid not null references public.devices(id) on delete cascade,
    status public.session_status not null default 'active',
    started_at timestamptz not null,
    ended_at timestamptz,
    start_level smallint not null check (start_level between 0 and 100),
    end_level smallint check (end_level between 0 and 100),
    target_minutes integer not null check (target_minutes between 1 and 720),
    allowed_app_count smallint not null check (allowed_app_count between 1 and 6),
    created_at timestamptz not null default now(),
    constraint sessions_time_order check (ended_at is null or ended_at >= started_at),
    constraint sessions_state_shape check (
        (status = 'active' and ended_at is null and end_level is null)
        or (status = 'completed' and ended_at is not null and end_level is not null)
        or (status = 'abandoned' and ended_at is not null)
    )
);

-- A device can only be inside one active session. This is the hard guarantee
-- behind "one session at a time", regardless of what the app tries.
create unique index if not exists sessions_one_active_per_device
    on public.sessions(device_id)
    where status = 'active';

create index if not exists sessions_device_started_idx
    on public.sessions(device_id, started_at desc);

-- ---------------------------------------------------------------------------
-- battery_samples
-- ---------------------------------------------------------------------------
create table if not exists public.battery_samples (
    id uuid primary key,
    session_id uuid not null references public.sessions(id) on delete cascade,
    level smallint not null check (level between 0 and 100),
    charging boolean not null default false,
    sampled_at timestamptz not null,
    created_at timestamptz not null default now()
);

create index if not exists samples_session_time_idx
    on public.battery_samples(session_id, sampled_at);

-- ---------------------------------------------------------------------------
-- diagnostic_logs  (counts only; no app names, no screen content)
-- ---------------------------------------------------------------------------
create table if not exists public.diagnostic_logs (
    id uuid primary key,
    device_id uuid not null references public.devices(id) on delete cascade,
    session_id uuid references public.sessions(id) on delete set null,
    payload jsonb not null,
    created_at timestamptz not null default now(),
    constraint diagnostic_payload_object check (jsonb_typeof(payload) = 'object'),
    constraint diagnostic_payload_size check (pg_column_size(payload) <= 20000)
);

create index if not exists diagnostics_device_time_idx
    on public.diagnostic_logs(device_id, created_at desc);

-- ---------------------------------------------------------------------------
-- private source backup (service role only)
-- ---------------------------------------------------------------------------
create table if not exists public.source_snapshots (
    id uuid primary key default gen_random_uuid(),
    label text not null unique check (char_length(label) between 1 and 40),
    file_count integer not null default 0 check (file_count >= 0),
    created_at timestamptz not null default now()
);

create table if not exists public.source_files (
    id uuid primary key default gen_random_uuid(),
    snapshot_id uuid not null references public.source_snapshots(id) on delete cascade,
    path text not null check (char_length(path) <= 400),
    sha256 text not null check (char_length(sha256) = 64),
    content text not null,
    bytes integer not null check (bytes >= 0),
    created_at timestamptz not null default now(),
    unique (snapshot_id, path)
);

-- ---------------------------------------------------------------------------
-- profile creation for every auth user (including anonymous sign-ins)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (id)
    values (new.id)
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row
    execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- session transition rules
-- ---------------------------------------------------------------------------
create or replace function public.enforce_session_insert()
returns trigger
language plpgsql
as $$
begin
    if new.status <> 'active' then
        raise exception 'a session must start active';
    end if;
    if new.ended_at is not null or new.end_level is not null then
        raise exception 'a new session cannot already be closed';
    end if;
    return new;
end;
$$;

drop trigger if exists sessions_insert_guard on public.sessions;
create trigger sessions_insert_guard
    before insert on public.sessions
    for each row
    execute function public.enforce_session_insert();

create or replace function public.enforce_session_update()
returns trigger
language plpgsql
as $$
begin
    if old.status <> 'active' then
        raise exception 'a closed session cannot be reopened or changed';
    end if;
    if new.id <> old.id
        or new.device_id <> old.device_id
        or new.started_at <> old.started_at
        or new.start_level <> old.start_level
        or new.target_minutes <> old.target_minutes
        or new.allowed_app_count <> old.allowed_app_count then
        raise exception 'session identity fields are immutable';
    end if;
    if new.status not in ('completed', 'abandoned') then
        raise exception 'a session can only move to completed or abandoned';
    end if;
    if new.ended_at is null then
        raise exception 'a closing session needs ended_at';
    end if;
    if new.status = 'completed' and new.end_level is null then
        raise exception 'a completed session needs end_level';
    end if;
    return new;
end;
$$;

drop trigger if exists sessions_update_guard on public.sessions;
create trigger sessions_update_guard
    before update on public.sessions
    for each row
    execute function public.enforce_session_update();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.devices enable row level security;
alter table public.sessions enable row level security;
alter table public.battery_samples enable row level security;
alter table public.diagnostic_logs enable row level security;
alter table public.source_snapshots enable row level security;
alter table public.source_files enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
    for select to authenticated
    using (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
    for update to authenticated
    using (id = auth.uid())
    with check (id = auth.uid());

drop policy if exists devices_select_own on public.devices;
create policy devices_select_own on public.devices
    for select to authenticated
    using (owner_id = auth.uid());

drop policy if exists devices_insert_own on public.devices;
create policy devices_insert_own on public.devices
    for insert to authenticated
    with check (owner_id = auth.uid());

drop policy if exists devices_update_own on public.devices;
create policy devices_update_own on public.devices
    for update to authenticated
    using (owner_id = auth.uid())
    with check (owner_id = auth.uid());

drop policy if exists devices_delete_own on public.devices;
create policy devices_delete_own on public.devices
    for delete to authenticated
    using (owner_id = auth.uid());

drop policy if exists sessions_select_own on public.sessions;
create policy sessions_select_own on public.sessions
    for select to authenticated
    using (
        exists (
            select 1 from public.devices d
            where d.id = sessions.device_id and d.owner_id = auth.uid()
        )
    );

drop policy if exists sessions_insert_own on public.sessions;
create policy sessions_insert_own on public.sessions
    for insert to authenticated
    with check (
        exists (
            select 1 from public.devices d
            where d.id = sessions.device_id and d.owner_id = auth.uid()
        )
    );

drop policy if exists sessions_update_own on public.sessions;
create policy sessions_update_own on public.sessions
    for update to authenticated
    using (
        exists (
            select 1 from public.devices d
            where d.id = sessions.device_id and d.owner_id = auth.uid()
        )
    )
    with check (
        exists (
            select 1 from public.devices d
            where d.id = sessions.device_id and d.owner_id = auth.uid()
        )
    );

drop policy if exists sessions_delete_own on public.sessions;
create policy sessions_delete_own on public.sessions
    for delete to authenticated
    using (
        exists (
            select 1 from public.devices d
            where d.id = sessions.device_id and d.owner_id = auth.uid()
        )
    );

drop policy if exists samples_select_own on public.battery_samples;
create policy samples_select_own on public.battery_samples
    for select to authenticated
    using (
        exists (
            select 1
            from public.sessions s
            join public.devices d on d.id = s.device_id
            where s.id = battery_samples.session_id and d.owner_id = auth.uid()
        )
    );

drop policy if exists samples_insert_own on public.battery_samples;
create policy samples_insert_own on public.battery_samples
    for insert to authenticated
    with check (
        exists (
            select 1
            from public.sessions s
            join public.devices d on d.id = s.device_id
            where s.id = battery_samples.session_id and d.owner_id = auth.uid()
        )
    );

drop policy if exists diagnostics_select_own on public.diagnostic_logs;
create policy diagnostics_select_own on public.diagnostic_logs
    for select to authenticated
    using (
        exists (
            select 1 from public.devices d
            where d.id = diagnostic_logs.device_id and d.owner_id = auth.uid()
        )
    );

drop policy if exists diagnostics_insert_own on public.diagnostic_logs;
create policy diagnostics_insert_own on public.diagnostic_logs
    for insert to authenticated
    with check (
        exists (
            select 1 from public.devices d
            where d.id = diagnostic_logs.device_id and d.owner_id = auth.uid()
        )
    );

-- source_snapshots / source_files intentionally have NO policies.
-- RLS plus revoked grants means only the service role can touch them.

-- ---------------------------------------------------------------------------
-- Column-level privileges: even a compromised client cannot rewrite history.
-- ---------------------------------------------------------------------------
revoke all on public.profiles from anon, authenticated;
revoke all on public.devices from anon, authenticated;
revoke all on public.sessions from anon, authenticated;
revoke all on public.battery_samples from anon, authenticated;
revoke all on public.diagnostic_logs from anon, authenticated;
revoke all on public.source_snapshots from anon, authenticated;
revoke all on public.source_files from anon, authenticated;

grant select on public.profiles to authenticated;
grant insert (id) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select on public.devices to authenticated;
grant insert (owner_id, installation_id, platform, brand, model, os_version, last_seen)
    on public.devices to authenticated;
grant update (brand, model, os_version, last_seen) on public.devices to authenticated;
grant delete on public.devices to authenticated;

grant select on public.sessions to authenticated;
grant insert (id, device_id, status, started_at, ended_at, start_level,
              end_level, target_minutes, allowed_app_count)
    on public.sessions to authenticated;
grant update (status, ended_at, end_level) on public.sessions to authenticated;
grant delete on public.sessions to authenticated;

grant select on public.battery_samples to authenticated;
grant insert (id, session_id, level, charging, sampled_at)
    on public.battery_samples to authenticated;

grant select on public.diagnostic_logs to authenticated;
grant insert (id, device_id, session_id, payload, created_at)
    on public.diagnostic_logs to authenticated;

-- Trigger helper is not a public API.
revoke all on function public.handle_new_user() from public;
revoke all on function public.handle_new_user() from anon, authenticated;

-- Anonymous sign-in must be enabled in Auth settings (Dashboard > Auth >
-- Providers > Anonymous). It is the only manual dashboard step.
