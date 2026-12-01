-- Wallet stamp card: the customer's card in Apple Wallet and Google Wallet, kept up to date.
--
-- How updates reach phones: when a customer's card changes (stamps, name, birthday gift, a message),
-- wallet_changed_at moves. The app's wallet job (/api/cron/wallet, and right after a sale) sends
-- each changed card to Apple and Google, then sets wallet_pushed_at.

-------------------------------------------------------------------------------
-- Customers
-------------------------------------------------------------------------------
alter table public.customers
  add column if not exists wallet_changed_at timestamptz not null default now(),
  add column if not exists wallet_pushed_at timestamptz,
  add column if not exists google_wallet_at timestamptz,   -- opened "Add to Google Wallet" (card may be saved)
  add column if not exists wallet_message text,           -- a note to this customer, shown on their card
  add column if not exists wallet_message_at timestamptz,
  add column if not exists wallet_last jsonb;             -- what the phones were last sent (free drinks, message, gift)

create or replace function public.customers_wallet_changed()
returns trigger
language plpgsql
as $$
begin
  if new.stamps is distinct from old.stamps
     or new.name is distinct from old.name
     or new.locale is distinct from old.locale
     or new.birthday_gift_until is distinct from old.birthday_gift_until
     or new.wallet_message is distinct from old.wallet_message then
    new.wallet_changed_at := clock_timestamp();  -- not now(): later changes in the same transaction still count
  end if;
  return new;
end $$;

drop trigger if exists customers_wallet_changed on public.customers;
create trigger customers_wallet_changed before update on public.customers
  for each row execute function public.customers_wallet_changed();

create index if not exists customers_wallet_pending on public.customers (wallet_changed_at)
  where wallet_pushed_at is null or wallet_changed_at > wallet_pushed_at;

-------------------------------------------------------------------------------
-- A message on every card ("Double stamps today!")
-------------------------------------------------------------------------------
alter table public.cafe_settings
  add column if not exists wallet_message text,
  add column if not exists wallet_message_at timestamptz;

-------------------------------------------------------------------------------
-- Apple Wallet: iPhones that hold a card (Apple's pass web service registers them)
-------------------------------------------------------------------------------
create table if not exists public.wallet_registrations (
  device_id text not null,
  customer_id uuid not null references public.customers (id) on delete cascade,
  push_token text not null,
  created_at timestamptz not null default now(),
  primary key (device_id, customer_id)
);
create index if not exists wallet_registrations_customer on public.wallet_registrations (customer_id);
alter table public.wallet_registrations enable row level security;
-- No policies: only the server (service role) reads or writes it.

-------------------------------------------------------------------------------
-- Wallet setup (one row). Holds the signing key and certificates, so no one but the server can read
-- it: row level security on, no policies, and no grants to signed-in users.
-------------------------------------------------------------------------------
create table if not exists public.wallet_config (
  id smallint primary key default 1 check (id = 1),
  apple_team_id text,
  apple_pass_type_id text,
  apple_key_pem text,        -- private key, made by the app (never leaves the server)
  apple_csr_pem text,        -- the request file uploaded to Apple
  apple_cert_pem text,       -- the certificate Apple gives back
  apple_wwdr_pem text,       -- Apple's intermediate certificate
  google_issuer_id text,
  google_service_account jsonb,
  google_class_ready boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.wallet_config enable row level security;
revoke all on public.wallet_config from anon, authenticated;
revoke all on public.wallet_registrations from anon, authenticated;

-------------------------------------------------------------------------------
-- The wallet job: which cards changed since they were last sent. Cards in no wallet are just
-- marked as sent. Server only.
-------------------------------------------------------------------------------
create or replace function public.wallet_due(p_limit integer default 200)
returns table (id uuid)
language plpgsql security definer set search_path = public
as $$
begin
  update public.customers c set wallet_pushed_at = c.wallet_changed_at
   where (c.wallet_pushed_at is null or c.wallet_changed_at > c.wallet_pushed_at)
     and c.google_wallet_at is null
     and not exists (select 1 from public.wallet_registrations r where r.customer_id = c.id);
  return query
    select c.id from public.customers c
     where (c.wallet_pushed_at is null or c.wallet_changed_at > c.wallet_pushed_at)
     order by c.wallet_changed_at
     limit p_limit;
end $$;
revoke all on function public.wallet_due(integer) from public, anon, authenticated;
grant execute on function public.wallet_due(integer) to service_role;
