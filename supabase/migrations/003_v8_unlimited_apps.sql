-- v8 removes the six-app allow list.
--
-- The column keeps its old name for wire compatibility, but now carries the
-- count of recently used apps at session start. Package names are still never
-- uploaded; this is a count only. 0 is valid because a fresh install can have
-- no recent apps, and 500 matches MAX_TELEMETRY_APP_COUNT on the client.

alter table public.sessions
    drop constraint if exists sessions_allowed_app_count_check;

alter table public.sessions
    add constraint sessions_allowed_app_count_check
    check (allowed_app_count between 0 and 500);

comment on column public.sessions.allowed_app_count is
    'v8: count of recently used apps when the session started (0-500), not an allow list. No app names are stored.';
