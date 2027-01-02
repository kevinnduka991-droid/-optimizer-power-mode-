-- Advertising space sold directly by the owner.
--
-- Add one row per advertiser in the Supabase table editor. The app shows a
-- live row after a session summary. The app can read only the columns it
-- displays, and only while the ad is live; it can never add or change an ad.

create table if not exists public.sponsor_ads (
    id uuid primary key default gen_random_uuid(),
    advertiser text not null check (char_length(advertiser) between 1 and 40),
    headline text not null check (char_length(headline) between 1 and 60),
    body text not null default '' check (char_length(body) <= 160),
    button_label text not null default 'Learn more' check (char_length(button_label) between 1 and 24),
    link_url text not null check (link_url ~ '^https://[^\s]+$' and char_length(link_url) <= 500),
    image_url text check (image_url ~ '^https://[^\s]+$' and char_length(image_url) <= 500),
    starts_at timestamptz not null default now(),
    ends_at timestamptz not null,
    active boolean not null default false,
    views bigint not null default 0,
    taps bigint not null default 0,
    created_at timestamptz not null default now(),
    check (ends_at > starts_at)
);

alter table public.sponsor_ads enable row level security;
revoke all on table public.sponsor_ads from public, anon, authenticated;
grant select (id, advertiser, headline, body, button_label, link_url, image_url, starts_at, ends_at, active)
    on public.sponsor_ads to anon, authenticated;

drop policy if exists "live sponsor ads are public" on public.sponsor_ads;
create policy "live sponsor ads are public" on public.sponsor_ads
    for select to anon, authenticated
    using (active and now() >= starts_at and now() < ends_at);

-- Counts only: no user, device or session is recorded.
create or replace function public.count_sponsor_ad(ad uuid, event text)
returns void
language sql
security definer
set search_path = ''
as $$
    update public.sponsor_ads
    set views = views + (event = 'view')::int,
        taps = taps + (event = 'tap')::int
    where id = ad
      and event in ('view', 'tap')
      and active and now() >= starts_at and now() < ends_at;
$$;

revoke all on function public.count_sponsor_ad(uuid, text) from public;
grant execute on function public.count_sponsor_ad(uuid, text) to anon, authenticated;
