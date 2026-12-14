-- Security hardening pass.
-- This is deliberately separate so it is obvious in the migration history.

-- 1. The Supabase helper some templates install (rls_auto_enable) must never
--    be callable from the public API. The safety net itself can stay.
do $$
declare
    fn record;
begin
    for fn in
        select p.oid::regprocedure as identity
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'rls_auto_enable'
    loop
        execute format('revoke all on function %s from public', fn.identity);
        execute format('revoke all on function %s from anon, authenticated', fn.identity);
    end loop;
end
$$;

-- 2. Refuse to leave a table without RLS. This runs at migration time, so a
--    future table added carelessly fails the deploy instead of leaking data.
do $$
declare
    missing text;
begin
    select string_agg(format('%I.%I', schemaname, tablename), ', ')
    into missing
    from pg_tables
    where schemaname = 'public'
      and tablename in (
          'profiles', 'devices', 'sessions', 'battery_samples',
          'diagnostic_logs', 'source_snapshots', 'source_files'
      )
      and rowsecurity = false;

    if missing is not null then
        raise exception 'RLS is disabled on: %', missing;
    end if;
end
$$;

-- 3. The private backup tables are service-role only. Belt and braces: RLS is
--    on, no policies exist, and public roles have no grants.
revoke all on public.source_snapshots from public, anon, authenticated;
revoke all on public.source_files from public, anon, authenticated;

-- 4. Anonymous users are authenticated, but must never act as the table owner.
alter default privileges in schema public
    revoke all on tables from anon, authenticated;

-- 5. Diagnostics are count-only. Reject an obvious attempt to smuggle data
--    in a payload key rather than relying on the client.
create or replace function public.guard_diagnostic_payload()
returns trigger
language plpgsql
as $$
begin
    if new.payload ? 'package'
        or new.payload ? 'packageName'
        or new.payload ? 'app'
        or new.payload ? 'text' then
        raise exception 'diagnostic payload must contain counts and event names only';
    end if;
    return new;
end;
$$;

drop trigger if exists diagnostics_payload_guard on public.diagnostic_logs;
create trigger diagnostics_payload_guard
    before insert or update on public.diagnostic_logs
    for each row
    execute function public.guard_diagnostic_payload();

revoke all on function public.guard_diagnostic_payload() from public, anon, authenticated;
