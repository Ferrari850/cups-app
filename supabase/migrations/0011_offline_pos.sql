-- Offline POS: orders taken while the internet is down are kept on the POS device and sent
-- when the connection is back. This makes sending an order safe to repeat:
--   * orders.client_ref: an id the POS gives each order before sending it. If the same order
--     arrives twice (the answer got lost, or a saved order is retried), the order already made
--     is returned and nothing is added twice.
--   * orders.taken_at: when the order was actually taken (the same as created_at for normal
--     orders; earlier for orders sent after an outage). Receipts show this time.
--   * place_order with "offline": true: the sale already happened, so it is recorded at the
--     price the POS showed, even if the item was switched off, sold out or repriced since, and
--     on the business day it was sold.
--
-- Run once on top of 0009, in the Supabase SQL editor. Safe to run more than once.
-- All or nothing: if any step fails, nothing is changed.
begin;

alter table public.orders add column if not exists client_ref uuid;
alter table public.orders add column if not exists taken_at timestamptz;
create unique index if not exists orders_client_ref_key on public.orders (client_ref) where client_ref is not null;

-------------------------------------------------------------------------------
-- Same as 0009, plus client_ref (no double orders) and offline orders.
-------------------------------------------------------------------------------
create or replace function public.place_order(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  ch public.channels;
  reg uuid;
  bdate date := (now() at time zone 'Asia/Dubai')::date;
  v_ref uuid := nullif(p ->> 'client_ref', '')::uuid;
  v_offline boolean := coalesce((p ->> 'offline')::boolean, false);
  v_taken timestamptz := nullif(p ->> 'taken_at', '')::timestamptz;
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
  max_sel integer;
begin
  if public.my_role() is null then raise exception 'Not allowed'; end if;
  select * into ch from public.channels where id = (p ->> 'channel_id')::uuid and active;
  if ch.id is null then raise exception 'unknown_channel'; end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0 then raise exception 'empty_order'; end if;

  -- Sent twice (the connection dropped before the answer came back, or the POS retried a saved
  -- order): give back the order already made instead of making a second one.
  if v_ref is not null then
    perform pg_advisory_xact_lock(hashtext('cups_order_' || v_ref::text));
    select o.id, o.ticket_no, o.invoice_no, o.total into ex from public.orders o where o.client_ref = v_ref;
    if ex.id is not null then
      return jsonb_build_object('id', ex.id, 'ticket_no', ex.ticket_no, 'invoice_no', ex.invoice_no,
                                'total', ex.total, 'duplicate', true);
    end if;
  end if;

  -- Taken while offline: it belongs to the day it was sold (if that was in the last 3 days).
  if v_taken is null or v_taken > now() + interval '10 minutes' or v_taken < now() - interval '3 days' then
    v_taken := null;
  elsif v_offline then
    bdate := (v_taken at time zone 'Asia/Dubai')::date;
  end if;

  select id into reg from public.registers where closed_at is null;

  perform pg_advisory_xact_lock(hashtext('cups_ticket_' || bdate));
  select coalesce(max(ticket_no), 0) + 1 into ticket from public.orders where business_date = bdate;

  insert into public.orders (ticket_no, business_date, channel_id, car_plate, car_color, parking_spot,
                             customer_name, customer_phone, external_ref, notes, total, vat,
                             staff_id, register_id, client_ref, taken_at)
  values (ticket, bdate, ch.id,
          nullif(upper(trim(p ->> 'car_plate')), ''), nullif(trim(p ->> 'car_color'), ''),
          nullif(trim(p ->> 'parking_spot'), ''), nullif(trim(p ->> 'customer_name'), ''),
          nullif(trim(p ->> 'customer_phone'), ''), nullif(trim(p ->> 'external_ref'), ''),
          nullif(trim(p ->> 'notes'), ''), 0, 0, auth.uid(), reg, v_ref, coalesce(v_taken, now()))
  returning id, invoice_no into oid, inv;

  for ln in select * from jsonb_array_elements(p -> 'lines') loop
    n := n + 1;
    v_qty := coalesce((ln ->> 'qty')::integer, 1);
    if v_qty < 1 or v_qty > 99 then raise exception 'bad_quantity'; end if;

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

    v_price := base;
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

    insert into public.order_lines (order_id, menu_item_id, name, name_ar, category, qty, unit_price,
                                    line_total, unit_cost, packaging_cost, modifiers, note, sort)
    values (oid, m.id, m.name, m.name_ar, m.category, v_qty, v_price, v_price * v_qty,
            v_cost, m.pack_cost, mods, nullif(trim(ln ->> 'note'), ''), n);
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

  return jsonb_build_object('id', oid, 'ticket_no', ticket, 'invoice_no', inv, 'total', v_total);
end $$;

commit;
