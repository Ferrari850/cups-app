-- Customer profiles and the stamp card.
--
--   * A customer is just a phone number. The cashier types it at the POS and the customer is on the
--     stamp card. Name, birthday and language are optional; the customer adds them on their own page.
--   * Every drink in a stamp category (coffee by default) gets one stamp. On a "double stamps" day it
--     gets two. Managers can give bonus stamps. A set number of stamps (9 by default) is one free drink.
--   * Birthday: on the day, the customer gets one free drink to use within a week (shown at the POS),
--     and one message if they said yes to it. No other messages unless they opt in.
--   * The customer's own page (a private link, no password) shows the stamp card, their receipts and
--     their profile, and has "Delete my data".
--   * A refunded order takes back its stamps and gives back a free drink it used.
--
-- Applied automatically by the "Database update" GitHub workflow when this file reaches main.
begin;

-------------------------------------------------------------------------------
-- Settings
-------------------------------------------------------------------------------
alter table public.cafe_settings add column if not exists loyalty_enabled boolean not null default true;
alter table public.cafe_settings add column if not exists stamps_per_reward integer not null default 9;
alter table public.cafe_settings add column if not exists stamp_categories text[] not null
  default array['Black Coffee', 'White', 'Filtered Coffee', 'Cold Coffee'];
alter table public.cafe_settings add column if not exists double_stamps_on date;       -- "double stamps today"
alter table public.cafe_settings add column if not exists birthday_messages boolean not null default true;
alter table public.cafe_settings add column if not exists birthday_gift_days integer not null default 7;
do $$ begin
  alter table public.cafe_settings add constraint stamps_per_reward_range check (stamps_per_reward between 2 and 50);
  alter table public.cafe_settings add constraint birthday_gift_days_range check (birthday_gift_days between 1 and 31);
exception when duplicate_object then null; end $$;

-------------------------------------------------------------------------------
-- Phone numbers: one form for every number, so 050 123 4567, +971 50 123 4567 and 00971501234567
-- are the same customer. UAE mobile numbers without a country code get 971.
-------------------------------------------------------------------------------
create or replace function public.normalize_phone(p text)
returns text
language plpgsql immutable
as $$
declare d text := regexp_replace(translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g');
begin
  if d like '00%' then d := substr(d, 3); end if;
  if length(d) = 10 and d like '05%' then d := '971' || substr(d, 2);
  elsif length(d) = 9 and d like '5%' then d := '971' || d;
  end if;
  if length(d) < 8 or length(d) > 15 then return null; end if;
  return d;
end $$;

-------------------------------------------------------------------------------
-- Customers
-------------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,                 -- normalize_phone(), e.g. 971501234567
  name text,
  birth_month smallint check (birth_month between 1 and 12),
  birth_day smallint check (birth_day between 1 and 31),
  locale text not null default 'en' check (locale in ('en', 'ar')),
  birthday_messages boolean not null default false,  -- said yes to the birthday message
  offers_messages boolean not null default false,    -- said yes to offers (off unless they turn it on)
  stamps integer not null default 0 check (stamps >= 0),  -- balance: sum of stamp_events, never below 0
  birthday_gift_until date,                   -- birthday free drink, usable up to this day
  birthday_gift_year integer,                 -- the year the last birthday gift was given (once a year)
  visits integer not null default 0,
  last_visit_at timestamptz,
  -- The customer's private page is /my/<link_token>. Random, cannot be guessed.
  link_token text not null unique
    default translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_'),
  link_sent_at timestamptz,
  welcomed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists customers_birthday on public.customers (birth_month, birth_day);
create index if not exists customers_name on public.customers (lower(name));

alter table public.orders add column if not exists customer_id uuid references public.customers (id) on delete set null;
create index if not exists orders_customer on public.orders (customer_id, created_at desc) where customer_id is not null;

-- Every stamp in or out, so the card can always be explained.
create table if not exists public.stamp_events (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  kind text not null check (kind in ('purchase', 'bonus', 'reward', 'birthday', 'refund', 'adjust')),
  stamps integer not null,                    -- + earned, - used or taken back
  note text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists stamp_events_customer on public.stamp_events (customer_id, created_at desc);
create index if not exists stamp_events_order on public.stamp_events (order_id) where order_id is not null;

-- Messages sent to customers (WhatsApp or SMS), to keep them few and to show what went out.
create table if not exists public.customer_messages (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  kind text not null check (kind in ('welcome', 'link', 'birthday')),
  status text not null check (status in ('sent', 'failed', 'skipped')),
  error text,
  created_at timestamptz not null default now()
);
create index if not exists customer_messages_customer on public.customer_messages (customer_id, created_at desc);

alter table public.customers enable row level security;
alter table public.stamp_events enable row level security;
alter table public.customer_messages enable row level security;

-- Owner and managers see customers. Cashiers only reach them through the POS functions below.
-- The customer's own page is served by the app's server (service role), checked by link_token.
drop policy if exists "mgr customers" on public.customers;
drop policy if exists "mgr customers update" on public.customers;
drop policy if exists "mgr customers delete" on public.customers;
drop policy if exists "mgr stamp events" on public.stamp_events;
drop policy if exists "mgr customer messages" on public.customer_messages;
create policy "mgr customers" on public.customers for select to authenticated using (public.is_manager());
create policy "mgr customers update" on public.customers for update to authenticated using (public.is_manager()) with check (public.is_manager());
create policy "mgr customers delete" on public.customers for delete to authenticated using (public.is_manager());
create policy "mgr stamp events" on public.stamp_events for select to authenticated using (public.is_manager());
create policy "mgr customer messages" on public.customer_messages for select to authenticated using (public.is_manager());

-------------------------------------------------------------------------------
-- Stamp card helpers
-------------------------------------------------------------------------------
/** Today's date in Dubai. */
create or replace function public.dubai_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Dubai')::date $$;

/** Adds (or takes away) stamps and records why. The balance never goes below 0. */
create or replace function public.add_stamps(p_customer uuid, p_order uuid, p_kind text, p_stamps integer, p_note text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(p_stamps, 0) = 0 and p_kind not in ('birthday') then return; end if;
  insert into public.stamp_events (customer_id, order_id, kind, stamps, note, created_by)
  values (p_customer, p_order, p_kind, coalesce(p_stamps, 0), nullif(trim(p_note), ''), auth.uid());
  update public.customers set stamps = greatest(stamps + coalesce(p_stamps, 0), 0) where id = p_customer;
end $$;
revoke all on function public.add_stamps(uuid, uuid, text, integer, text) from public, anon, authenticated;

/** What the POS shows for a customer: stamps, free drinks, birthday gift. */
create or replace function public.customer_card(c public.customers)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'stamps', c.stamps,
    'per_reward', s.stamps_per_reward,
    'free_drinks', c.stamps / s.stamps_per_reward,
    'card_stamps', c.stamps % s.stamps_per_reward,
    'birthday_gift', c.birthday_gift_until is not null and c.birthday_gift_until >= public.dubai_today(),
    'birthday_gift_until', case when c.birthday_gift_until >= public.dubai_today() then c.birthday_gift_until end,
    'birthday_today', c.birth_month = extract(month from public.dubai_today())
                      and c.birth_day = extract(day from public.dubai_today()),
    'visits', c.visits)
  from public.cafe_settings s limit 1
$$;
revoke all on function public.customer_card(public.customers) from public, anon;

/** POS: look a customer up by phone (does not create one; the order does). */
create or replace function public.pos_find_customer(p_phone text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_phone text := public.normalize_phone(p_phone);
  c public.customers;
begin
  if public.my_role() is null then raise exception 'Not allowed'; end if;
  if v_phone is null then raise exception 'bad_phone'; end if;
  select * into c from public.customers where phone = v_phone;
  if c.id is null then
    return jsonb_build_object('found', false, 'phone', v_phone);
  end if;
  return public.customer_card(c) || jsonb_build_object('found', true, 'phone', v_phone);
end $$;

/** POS done screen: the customer's private link, to show as a QR code they scan with their phone. */
create or replace function public.pos_customer_link(p_customer uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select link_token from public.customers where id = p_customer and public.my_role() is not null
$$;

/** Owner or manager gives bonus stamps (or takes some back with a negative number). */
create or replace function public.give_stamps(p_customer uuid, p_stamps integer, p_note text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare c public.customers;
begin
  if not public.is_manager() then raise exception 'Managers only'; end if;
  if p_stamps is null or p_stamps = 0 or abs(p_stamps) > 50 then raise exception 'bad_stamps'; end if;
  select * into c from public.customers where id = p_customer for update;
  if c.id is null then raise exception 'customer_not_found'; end if;
  perform public.add_stamps(c.id, null, case when p_stamps > 0 then 'bonus' else 'adjust' end, p_stamps, p_note);
  select * into c from public.customers where id = p_customer;
  return public.customer_card(c);
end $$;

-------------------------------------------------------------------------------
-- place_order: same as 0011, plus the stamp card.
--   p.loyalty_phone: the customer's phone (they join the stamp card with this order if new).
--   lines[].reward: true on a free drink (one cup, a stamp category). The drink is free; add-ons
--   are still charged. Uses the birthday gift first, then stamps.
-- Stamps are added for every cup in a stamp category (not the free one), doubled on a double
-- stamps day. Orders taken offline are recorded as they were sold (stamps are added when sent).
-------------------------------------------------------------------------------
create or replace function public.place_order(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  ch public.channels;
  st public.cafe_settings;
  reg uuid;
  bdate date := (now() at time zone 'Asia/Dubai')::date;
  v_ref uuid := nullif(p ->> 'client_ref', '')::uuid;
  v_offline boolean := coalesce((p ->> 'offline')::boolean, false);
  v_taken timestamptz := nullif(p ->> 'taken_at', '')::timestamptz;
  v_cphone text := public.normalize_phone(p ->> 'loyalty_phone');
  cust public.customers;
  v_new_customer boolean := false;
  v_reward boolean;
  v_rewards integer := 0;
  v_cups integer := 0;
  v_earned integer := 0;
  v_note text;
  ex record;
  oid uuid;
  ticket integer;
  inv bigint;
  ln jsonb;
  m record;
  opt record;
  base numeric;
  v_price numeric;
  v_cost numeric;
  mods jsonb;
  v_qty integer;
  v_total numeric := 0;
  cost_total numeric := 0;
  paid numeric := 0;
  pay jsonb;
  n integer := 0;
  i integer;
  max_sel integer;
begin
  if public.my_role() is null then raise exception 'Not allowed'; end if;
  select * into ch from public.channels where id = (p ->> 'channel_id')::uuid and active;
  if ch.id is null then raise exception 'unknown_channel'; end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0 then raise exception 'empty_order'; end if;
  select * into st from public.cafe_settings limit 1;

  -- Sent twice (the connection dropped before the answer came back, or the POS retried a saved
  -- order): give back the order already made instead of making a second one.
  if v_ref is not null then
    perform pg_advisory_xact_lock(hashtext('cups_order_' || v_ref::text));
    select o.id, o.ticket_no, o.invoice_no, o.total, o.customer_id into ex from public.orders o where o.client_ref = v_ref;
    if ex.id is not null then
      select * into cust from public.customers where id = ex.customer_id;
      return jsonb_build_object('id', ex.id, 'ticket_no', ex.ticket_no, 'invoice_no', ex.invoice_no,
                                'total', ex.total, 'duplicate', true,
                                'customer', case when cust.id is not null then public.customer_card(cust)
                                  || jsonb_build_object('earned', (select coalesce(sum(stamps), 0) from public.stamp_events
                                                                    where order_id = ex.id and kind = 'purchase'), 'new', false) end);
    end if;
  end if;

  -- Taken while offline: it belongs to the day it was sold (if that was in the last 3 days).
  if v_taken is null or v_taken > now() + interval '10 minutes' or v_taken < now() - interval '3 days' then
    v_taken := null;
  elsif v_offline then
    bdate := (v_taken at time zone 'Asia/Dubai')::date;
  end if;

  -- Stamp card: find the customer by phone, or add them (they join with this order).
  if v_cphone is not null and coalesce(st.loyalty_enabled, false) then
    insert into public.customers (phone, created_by) values (v_cphone, auth.uid())
      on conflict (phone) do nothing
      returning true into v_new_customer;
    v_new_customer := coalesce(v_new_customer, false);
    select * into cust from public.customers where phone = v_cphone for update;
  end if;

  select id into reg from public.registers where closed_at is null;

  perform pg_advisory_xact_lock(hashtext('cups_ticket_' || bdate));
  select coalesce(max(ticket_no), 0) + 1 into ticket from public.orders where business_date = bdate;

  insert into public.orders (ticket_no, business_date, channel_id, car_plate, car_color, parking_spot,
                             customer_name, customer_phone, external_ref, notes, total, vat,
                             staff_id, register_id, client_ref, taken_at, customer_id)
  values (ticket, bdate, ch.id,
          nullif(upper(trim(p ->> 'car_plate')), ''), nullif(trim(p ->> 'car_color'), ''),
          nullif(trim(p ->> 'parking_spot'), ''),
          coalesce(nullif(trim(p ->> 'customer_name'), ''), cust.name),
          nullif(trim(p ->> 'customer_phone'), ''), nullif(trim(p ->> 'external_ref'), ''),
          nullif(trim(p ->> 'notes'), ''), 0, 0, auth.uid(), reg, v_ref, coalesce(v_taken, now()), cust.id)
  returning id, invoice_no into oid, inv;

  for ln in select * from jsonb_array_elements(p -> 'lines') loop
    n := n + 1;
    v_qty := coalesce((ln ->> 'qty')::integer, 1);
    if v_qty < 1 or v_qty > 99 then raise exception 'bad_quantity'; end if;
    v_reward := coalesce((ln ->> 'reward')::boolean, false);

    select mi.*, coalesce(c.portion_cost, 0) as portion_cost, coalesce(c.packaging_cost, 0) as pack_cost,
           cp.price as fixed_price
      into m
      from public.menu_items mi
      left join public.menu_item_costs c on c.menu_item_id = mi.id
      left join public.channel_prices cp on cp.menu_item_id = mi.id and cp.channel_id = ch.id
      where mi.id = (ln ->> 'menu_item_id')::uuid;
    -- An order taken offline was already sold and paid: an item switched off or sold out since
    -- then is still recorded.
    if m.id is null or (not m.active and not v_offline) then raise exception 'item_not_available'; end if;
    if m.sold_out and not v_offline then raise exception 'sold_out: %', m.name; end if;
    base := coalesce(m.fixed_price, public.channel_price(m.selling_price, ch.price_multiplier, ch.round_to));
    if base is null then raise exception 'no_price: %', m.name; end if;

    -- A free drink from the stamp card: one cup of a stamp category, for a customer on the card.
    if v_reward and not v_offline then
      if cust.id is null then raise exception 'reward_no_customer'; end if;
      if v_qty <> 1 then raise exception 'bad_quantity'; end if;
      if not (coalesce(m.category, '') = any (st.stamp_categories)) then raise exception 'reward_not_eligible: %', m.name; end if;
    end if;

    v_price := case when v_reward then 0 else base end;
    v_cost := m.portion_cost;
    mods := '[]';
    for opt in
      select o.*, g.max_select, i.unit_cost as item_cost
      from public.modifier_options o
      join public.modifier_groups g on g.id = o.group_id
      join public.menu_item_modifier_groups mg on mg.group_id = g.id and mg.menu_item_id = m.id
      left join public.items i on i.id = o.item_id
      where o.active and o.id in (select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(ln -> 'options', '[]')) x)
      order by g.sort, o.sort
    loop
      v_price := v_price + coalesce(public.channel_price(opt.price_delta, ch.price_multiplier, ch.round_to), 0);
      v_cost := v_cost + coalesce(opt.quantity * opt.item_cost, 0);
      mods := mods || jsonb_build_object('id', opt.id, 'name', opt.name, 'name_ar', opt.name_ar,
        'price', public.channel_price(opt.price_delta, ch.price_multiplier, ch.round_to));
    end loop;
    if jsonb_array_length(mods) <> jsonb_array_length(coalesce(ln -> 'options', '[]')) and not v_offline then
      raise exception 'bad_options';
    end if;
    -- Offline: the customer paid the price the POS showed at the time, even if it changed since.
    if v_offline and (ln ->> 'unit_price') is not null then
      v_price := round((ln ->> 'unit_price')::numeric, 2);
    end if;
    -- No more picks in a group than it allows.
    select max(c) into max_sel from (
      select count(*) - max(g.max_select) as c
      from jsonb_array_elements(mods) x
      join public.modifier_options o on o.id = (x ->> 'id')::uuid
      join public.modifier_groups g on g.id = o.group_id
      group by g.id) s;
    if coalesce(max_sel, 0) > 0 and not v_offline then raise exception 'too_many_options'; end if;

    if cust.id is not null then
      if v_reward then v_rewards := v_rewards + 1;
      elsif coalesce(m.category, '') = any (st.stamp_categories) then v_cups := v_cups + v_qty;
      end if;
    end if;

    insert into public.order_lines (order_id, menu_item_id, name, name_ar, category, qty, unit_price,
                                    line_total, unit_cost, packaging_cost, modifiers, note, sort)
    values (oid, m.id, m.name, m.name_ar, m.category, v_qty, v_price, v_price * v_qty,
            v_cost, m.pack_cost, mods,
            nullif(trim(concat_ws(' · ', case when v_reward then 'Free drink (stamp card) / مشروب مجاني' end, nullif(trim(ln ->> 'note'), ''))), ''),
            n);
    v_total := v_total + v_price * v_qty;
    cost_total := cost_total + v_cost * v_qty;

    -- Stock out: the recipe (scaled to one portion, with waste), its packaging (already per
    -- portion) and each add-on's stock. Homemade items that are not stock-tracked come out as
    -- their ingredients.
    insert into public.stock_movements (item_id, qty, kind, order_id, created_by)
    select s.item_id, -sum(s.qty), 'sale', oid, auth.uid()
    from public.recipe_lines r
    cross join lateral public.stock_usage(
      r.item_id,
      r.quantity * (1 + r.waste_pct / 100)
        / (case when r.packaging then 1 else nullif(m.yield_portions, 0) end) * v_qty) s
    where r.menu_item_id = m.id
    group by s.item_id;

    insert into public.stock_movements (item_id, qty, kind, order_id, created_by)
    select s.item_id, -sum(s.qty), 'sale', oid, auth.uid()
    from jsonb_array_elements(mods) x
    join public.modifier_options o on o.id = (x ->> 'id')::uuid
    cross join lateral public.stock_usage(o.item_id, o.quantity * v_qty) s
    where o.item_id is not null and coalesce(o.quantity, 0) > 0 and not o.no_stock
    group by s.item_id;
  end loop;

  -- Payments must cover the order exactly (the tablet works out change for cash).
  for pay in select * from jsonb_array_elements(coalesce(p -> 'payments', '[]')) loop
    if (pay ->> 'method') not in ('cash', 'card', 'app') or (pay ->> 'amount')::numeric <= 0 then
      raise exception 'bad_payment';
    end if;
    insert into public.payments (order_id, method, amount, register_id, created_by)
    values (oid, pay ->> 'method', round((pay ->> 'amount')::numeric, 2), reg, auth.uid());
    paid := paid + round((pay ->> 'amount')::numeric, 2);
  end loop;
  if paid <> v_total and not v_offline then raise exception 'payment_mismatch: paid % of %', paid, v_total; end if;

  update public.orders
    set total = v_total, vat = round(v_total - v_total / 1.05, 2), cost = cost_total,
        commission = round(v_total * ch.commission_pct / 100, 2)
    where id = oid;

  -- Stamp card: free drinks used (birthday gift first, then stamps), then the stamps earned.
  if cust.id is not null then
    for i in 1 .. v_rewards loop
      select * into cust from public.customers where id = cust.id;
      if cust.birthday_gift_until is not null and cust.birthday_gift_until >= bdate then
        update public.customers set birthday_gift_until = null where id = cust.id;
        perform public.add_stamps(cust.id, oid, 'birthday', 0, 'Birthday free drink');
      elsif cust.stamps >= st.stamps_per_reward then
        perform public.add_stamps(cust.id, oid, 'reward', -st.stamps_per_reward, 'Free drink');
      elsif not v_offline then
        raise exception 'no_reward';
      end if;
    end loop;
    v_earned := v_cups * case when st.double_stamps_on = bdate then 2 else 1 end;
    v_note := case when st.double_stamps_on = bdate then 'Double stamps day' end;
    perform public.add_stamps(cust.id, oid, 'purchase', v_earned, v_note);
    update public.customers set visits = visits + 1, last_visit_at = coalesce(v_taken, now()) where id = cust.id;
    select * into cust from public.customers where id = cust.id;
  end if;

  return jsonb_build_object('id', oid, 'ticket_no', ticket, 'invoice_no', inv, 'total', v_total,
    'customer', case when cust.id is not null
      then public.customer_card(cust) || jsonb_build_object('earned', v_earned, 'new', v_new_customer) end);
end $$;

-------------------------------------------------------------------------------
-- Refund: the order's stamps are taken back and a free drink it used is given back.
-------------------------------------------------------------------------------
create or replace function public.refund_stamps()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_net integer;
  v_birthday boolean;
begin
  if new.customer_id is null then return new; end if;
  select coalesce(sum(stamps), 0), bool_or(kind = 'birthday') into v_net, v_birthday
    from public.stamp_events where order_id = new.id;
  if v_net <> 0 then
    perform public.add_stamps(new.customer_id, new.id, 'refund', -v_net, 'Order refunded');
  end if;
  if v_birthday then
    update public.customers set birthday_gift_until = greatest(coalesce(birthday_gift_until, public.dubai_today()), public.dubai_today())
      where id = new.customer_id;
  end if;
  return new;
end $$;
drop trigger if exists orders_refund_stamps on public.orders;
create trigger orders_refund_stamps after update of status on public.orders
  for each row when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
  execute function public.refund_stamps();

-------------------------------------------------------------------------------
-- Birthdays: run once a day by the app (service role). Gives each customer whose birthday is
-- today one free drink for the week (once a year) and returns them, so the app can send one
-- message to those who said yes and tell the managers. 29 February birthdays count on 28 February
-- in other years.
-------------------------------------------------------------------------------
create or replace function public.birthday_gifts_due()
returns table (id uuid, phone text, name text, locale text, link_token text, birthday_messages boolean, gift_until date)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare
  d date := public.dubai_today();
  st public.cafe_settings;
  leap boolean := extract(day from (date_trunc('year', d) + interval '2 months' - interval '1 day')) = 29;
begin
  select * into st from public.cafe_settings limit 1;
  if not coalesce(st.loyalty_enabled, false) then return; end if;
  return query
  with given as (
  update public.customers c
    set birthday_gift_until = d + (st.birthday_gift_days - 1),
        birthday_gift_year = extract(year from d)::integer
  where c.birth_month = extract(month from d)
    and (c.birth_day = extract(day from d)
         or (not leap and c.birth_month = 2 and c.birth_day = 29 and extract(day from d) = 28))
    and c.birthday_gift_year is distinct from extract(year from d)::integer
  returning c.id, c.phone, c.name, c.locale, c.link_token, c.birthday_messages and st.birthday_messages, c.birthday_gift_until)
  select * from given;
end $$;

-------------------------------------------------------------------------------
-- The customer's own page (served by the app's server with the service role).
-------------------------------------------------------------------------------
/** "Delete my data": the customer and their stamps go; their past receipts stay (VAT records) without their name or phone. */
create or replace function public.customer_forget(p_token text)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare c public.customers;
begin
  select * into c from public.customers where link_token = p_token;
  if c.id is null then return false; end if;
  update public.orders set customer_name = null, customer_phone = null where customer_id = c.id;
  delete from public.draw_entries where public.normalize_phone(phone) = c.phone;
  delete from public.customers where id = c.id;
  return true;
end $$;

revoke all on function public.pos_find_customer(text) from public, anon;
revoke all on function public.pos_customer_link(uuid) from public, anon;
revoke all on function public.give_stamps(uuid, integer, text) from public, anon;
revoke all on function public.birthday_gifts_due() from public, anon, authenticated;
revoke all on function public.customer_forget(text) from public, anon, authenticated;
grant execute on function public.pos_find_customer(text) to authenticated;
grant execute on function public.pos_customer_link(uuid) to authenticated;
grant execute on function public.give_stamps(uuid, integer, text) to authenticated;
grant execute on function public.birthday_gifts_due() to service_role;
grant execute on function public.customer_forget(text) to service_role;

commit;
