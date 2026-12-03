-- Dine-in ordering by QR code.
--
--   * Each table has a QR code with its own random link (/t/<token>). A customer scans it, sees the
--     menu with photos, add-ons and bean/milk choices, and sends an order. No login, no app.
--   * The order waits at the POS as a "table order". Nothing is made until a cashier opens it in the
--     POS and takes the payment (pay at the counter for now). The POS then places a normal order
--     with the table order's id as its client_ref, so:
--       - the order gets the table number (orders.table_no), shown on the bar and kitchen screens;
--       - the table order is marked accepted and linked to the order, and the customer's phone
--         follows it as a normal sale: the customer gets the order number, status and stamps;
--       - opening the same table order twice can never make a second order (client_ref is unique).
--   * Customers can add their phone number: the order then joins or adds to their stamp card, exactly
--     like a phone typed at the POS (place_order does it).
--   * Online payment can be added later: a paid table order would call the same place_order.
--
-- place_order is not changed. Applied automatically by the "Database update" workflow on merge.
begin;

alter table public.cafe_settings add column if not exists table_ordering boolean not null default true;

-------------------------------------------------------------------------------
-- Tables in the cafe, each with its own QR link
-------------------------------------------------------------------------------
create table if not exists public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(trim(label)) between 1 and 20),
  -- The QR code opens /t/<token>. Random so table links can't be guessed from the number.
  token text not null unique
    default translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_'),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists dining_tables_label on public.dining_tables (lower(trim(label)));

-------------------------------------------------------------------------------
-- Orders sent from a table, waiting for the POS
-------------------------------------------------------------------------------
create table if not exists public.table_orders (
  id uuid primary key default gen_random_uuid(),   -- becomes orders.client_ref when accepted
  table_id uuid references public.dining_tables (id) on delete set null,
  table_label text not null,
  lines jsonb not null,                -- [{menu_item_id, qty, options: [uuid], note}]
  total numeric(10, 2) not null,       -- what the customer saw (the POS prices it again)
  phone text,                          -- normalize_phone(); joins the stamp card when accepted
  customer_name text,
  note text,
  locale text not null default 'en' check (locale in ('en', 'ar')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  order_id uuid references public.orders (id) on delete set null,
  handled_by uuid references public.profiles (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists table_orders_pending on public.table_orders (created_at) where status = 'pending';
create index if not exists table_orders_table on public.table_orders (table_id, created_at desc);

alter table public.orders add column if not exists table_no text;

alter table public.dining_tables enable row level security;
alter table public.table_orders enable row level security;

-- Staff see tables and table orders at the POS; managers add and change tables. Customers never
-- reach these tables directly: the app's server checks the table link and writes for them.
drop policy if exists "tables visible" on public.dining_tables;
drop policy if exists "mgr tables" on public.dining_tables;
drop policy if exists "table orders visible" on public.table_orders;
create policy "tables visible" on public.dining_tables for select to authenticated using (public.my_role() is not null);
create policy "mgr tables" on public.dining_tables for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
create policy "table orders visible" on public.table_orders for select to authenticated
  using (public.my_role() is not null);
grant select on public.dining_tables, public.table_orders to authenticated;
grant insert, update, delete on public.dining_tables to authenticated;

-------------------------------------------------------------------------------
-- The POS places the order with client_ref = the table order's id: tag it with the table and
-- mark the table order accepted.
-------------------------------------------------------------------------------
create or replace function public.order_from_table()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.client_ref is not null and new.table_no is null then
    select t.table_label into new.table_no from public.table_orders t where t.id = new.client_ref;
  end if;
  return new;
end $$;

create or replace function public.table_order_accepted()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.client_ref is not null then
    update public.table_orders
      set status = 'accepted', order_id = new.id, handled_by = coalesce(new.staff_id, handled_by), handled_at = now()
      where id = new.client_ref and order_id is null;
  end if;
  return new;
end $$;

drop trigger if exists orders_table_no on public.orders;
create trigger orders_table_no before insert on public.orders
  for each row execute function public.order_from_table();
drop trigger if exists orders_table_accepted on public.orders;
create trigger orders_table_accepted after insert on public.orders
  for each row execute function public.table_order_accepted();

-- The cashier declines a table order (a test, a joke, or the customer changed their mind).
create or replace function public.decline_table_order(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if public.my_role() is null then raise exception 'Not allowed'; end if;
  update public.table_orders
    set status = 'declined', handled_by = auth.uid(), handled_at = now()
    where id = p_id and status = 'pending';
end $$;
revoke all on function public.decline_table_order(uuid) from public, anon;
grant execute on function public.decline_table_order(uuid) to authenticated;
revoke all on function public.order_from_table() from public, anon, authenticated;
revoke all on function public.table_order_accepted() from public, anon, authenticated;

-- Best sellers of the last weeks, for "Popular" and "Goes well with" on the table menu.
-- Only the app's server calls it (service role).
create or replace function public.popular_menu_items(p_days integer default 30)
returns table (menu_item_id uuid, sold bigint)
language sql stable security definer set search_path = public
as $$
  select l.menu_item_id, sum(l.qty)::bigint
  from public.order_lines l
  join public.orders o on o.id = l.order_id
  where o.status <> 'cancelled' and l.menu_item_id is not null
    and o.business_date >= (now() at time zone 'Asia/Dubai')::date - greatest(p_days, 1)
  group by l.menu_item_id
  order by 2 desc
  limit 40
$$;
revoke all on function public.popular_menu_items(integer) from public, anon, authenticated;
grant execute on function public.popular_menu_items(integer) to service_role;

-- New table orders show up on the POS straight away.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'table_orders') then
    alter publication supabase_realtime add table public.table_orders;
  end if;
end $$;

commit;
