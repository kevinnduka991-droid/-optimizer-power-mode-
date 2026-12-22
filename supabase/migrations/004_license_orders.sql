-- Direct-APK licence orders (Stage 5).
--
-- Service-role only: the licence backend verifies signed payment webhooks and
-- records pending/paid/revoked orders here. RLS is enabled, no policies exist
-- and anon/authenticated lose all grants, so the app can never read or write
-- orders directly. No buyer email or card data is stored.
--
-- The app only receives a server-signed, device-bound entitlement token after
-- proving possession of the Android Keystore key whose fingerprint paid.

create table if not exists public.license_orders (
    order_id uuid primary key,
    provider text not null check (char_length(provider) between 1 and 40),
    provider_reference text unique,
    product_id text not null check (char_length(product_id) between 1 and 80),
    public_key text not null check (char_length(public_key) between 80 and 600),
    key_fingerprint text not null check (key_fingerprint ~ '^[0-9a-f]{64}$'),
    status text not null default 'pending'
        check (status in ('pending', 'paid', 'revoked')),
    amount integer not null check (amount > 0),
    currency text not null check (currency ~ '^[A-Z]{3}$'),
    created_at timestamptz not null default now(),
    paid_at timestamptz,
    revoked_at timestamptz,
    constraint license_orders_state_shape check (
        (status = 'pending' and paid_at is null and revoked_at is null)
        or (status = 'paid' and paid_at is not null and revoked_at is null)
        or (status = 'revoked' and revoked_at is not null)
    )
);

create index if not exists license_orders_fingerprint_idx
    on public.license_orders (key_fingerprint, status, created_at desc);

alter table public.license_orders enable row level security;

revoke all on table public.license_orders from public, anon, authenticated;

comment on table public.license_orders is
    'Direct-APK licence orders. Service-role only; no client access; never stores payment emails or card data.';
