-- Deal add-ons: "order a breakfast, get a coffee for AED 10" (Talabat breakfast deals).
--
-- An add-on option can now:
--   * be sold as a menu item (modifier_options.menu_item_id). Picking "Spanish Latte" on a Turkey
--     Croissant adds its own order line "Spanish Latte" at the deal price, which goes to the bar
--     screen and is costed and taken from stock with the Spanish Latte's own recipe;
--   * have its own price per channel (modifier_option_prices), instead of its extra price through
--     the channel's rule (x 1.37 on Talabat);
--   * be offered only on the channels where it has its own price (modifier_options.channel_only).
--
-- place_order is the same as 0015 otherwise. Nothing changes for existing add-ons.
begin;

alter table public.modifier_options
  add column if not exists menu_item_id uuid references public.menu_items (id) on delete set null,
  add column if not exists channel_only boolean not null default false;

create table if not exists public.modifier_option_prices (
  option_id uuid not null references public.modifier_options (id) on delete cascade,
  channel_id uuid not null references public.channels (id) on delete cascade,
  price numeric(10, 2) not null check (price >= 0),
  primary key (option_id, channel_id)
);
alter table public.modifier_option_prices enable row level security;
drop policy if exists "option prices visible" on public.modifier_option_prices;
create policy "option prices visible" on public.modifier_option_prices for select to authenticated using (true);
drop policy if exists "mgr option prices" on public.modifier_option_prices;
create policy "mgr option prices" on public.modifier_option_prices for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
grant select, insert, update, delete on public.modifier_option_prices to authenticated;
grant select on public.modifier_option_prices to service_role;

-------------------------------------------------------------------------------
-- place_order: as 0015, plus per-channel add-on prices, channel-only add-ons and deal drinks.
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
  v_opts uuid[];
  v_rcost numeric;
  v_pack numeric;
  v_opt_price numeric;
  v_picked integer;
  deals jsonb;
  dl jsonb;
  d record;
  v_deal_total numeric;
  v_dcost numeric;
  v_dpack numeric;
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
    -- The recipe's cost comes after the options, because a choice can swap its ingredients.
    v_cost := 0;
    v_opts := '{}';
    mods := '[]';
    deals := '[]';
    v_picked := 0;
    v_deal_total := 0;
    for opt in
      select o.*, g.max_select, i.unit_cost as item_cost, op.price as fixed_price,
             -- A choice on a recipe line (Beans, Milk...): its ingredient replaces the recipe's,
             -- so it is costed and taken from stock with the recipe, not added on top.
             exists (select 1 from public.recipe_lines r
                     where r.menu_item_id = m.id and r.choice_group_id = o.group_id) as is_choice
      from public.modifier_options o
      join public.modifier_groups g on g.id = o.group_id
      join public.menu_item_modifier_groups mg on mg.group_id = g.id and mg.menu_item_id = m.id
      left join public.items i on i.id = o.item_id
      left join public.modifier_option_prices op on op.option_id = o.id and op.channel_id = ch.id
      where o.active and o.id in (select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(ln -> 'options', '[]')) x)
      order by g.sort, o.sort
    loop
      v_picked := v_picked + 1;
      -- Only on some channels (e.g. the Talabat breakfast coffee): not offered anywhere else.
      if opt.channel_only and opt.fixed_price is null and not v_offline then
        raise exception 'option_not_on_channel: %', opt.name;
      end if;
      -- The add-on's own price on this channel, or its extra price through the channel's rule.
      v_opt_price := coalesce(opt.fixed_price, public.channel_price(opt.price_delta, ch.price_multiplier, ch.round_to), 0);
      -- A deal drink (option sold as a menu item): it becomes its own line below, so it goes to
      -- its own station and is costed and taken from stock with its own recipe.
      if opt.menu_item_id is not null then
        deals := deals || jsonb_build_object('option_id', opt.id, 'menu_item_id', opt.menu_item_id, 'price', v_opt_price);
        v_deal_total := v_deal_total + v_opt_price;
        continue;
      end if;
      v_price := v_price + v_opt_price;
      if not opt.is_choice then
        v_cost := v_cost + coalesce(opt.quantity * opt.item_cost, 0);
      end if;
      v_opts := v_opts || opt.id;
      mods := mods || jsonb_build_object('id', opt.id, 'name', opt.name, 'name_ar', opt.name_ar, 'price', v_opt_price);
    end loop;
    if v_picked <> jsonb_array_length(coalesce(ln -> 'options', '[]')) and not v_offline then
      raise exception 'bad_options';
    end if;
    -- One portion of the recipe, with the customer's choices swapped in.
    select coalesce(sum(u.qty * coalesce(u.unit_cost, 0)), 0),
           coalesce(sum(u.qty * coalesce(u.unit_cost, 0)) filter (where u.packaging), 0)
      into v_rcost, v_pack
      from public.recipe_usage(m.id, v_opts) u;
    v_cost := v_cost + v_rcost;
    -- Offline: the customer paid the price the POS showed at the time, even if it changed since.
    -- (The POS's price includes any deal drink, which has its own line here.)
    if v_offline and (ln ->> 'unit_price') is not null then
      v_price := greatest(round((ln ->> 'unit_price')::numeric, 2) - v_deal_total, 0);
    end if;
    -- No more picks in a group than it allows.
    select max(c) into max_sel from (
      select count(*) - max(g.max_select) as c
      from (select x ->> 'id' as id from jsonb_array_elements(mods) x
            union all select x ->> 'option_id' from jsonb_array_elements(deals) x) x
      join public.modifier_options o on o.id = x.id::uuid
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
            v_cost, v_pack, mods,
            nullif(trim(concat_ws(' · ', case when v_reward then 'Free drink (stamp card) / مشروب مجاني' end, nullif(trim(ln ->> 'note'), ''))), ''),
            n);
    v_total := v_total + v_price * v_qty;
    cost_total := cost_total + v_cost * v_qty;

    -- Stock out: the recipe (one portion, with waste and the customer's choices swapped in), its
    -- packaging and each add-on's stock. Homemade items that are not stock-tracked come out as
    -- their ingredients.
    insert into public.stock_movements (item_id, qty, kind, order_id, created_by)
    select s.item_id, -sum(s.qty), 'sale', oid, auth.uid()
    from public.recipe_usage(m.id, v_opts) u
    cross join lateral public.stock_usage(u.item_id, u.qty * v_qty) s
    group by s.item_id;

    insert into public.stock_movements (item_id, qty, kind, order_id, created_by)
    select s.item_id, -sum(s.qty), 'sale', oid, auth.uid()
    from jsonb_array_elements(mods) x
    join public.modifier_options o on o.id = (x ->> 'id')::uuid
    cross join lateral public.stock_usage(o.item_id, o.quantity * v_qty) s
    where o.item_id is not null and coalesce(o.quantity, 0) > 0 and not o.no_stock
      and not exists (select 1 from public.recipe_lines r
                      where r.menu_item_id = m.id and r.choice_group_id = o.group_id)
    group by s.item_id;

    -- Deal drinks: their own line, right after the item they came with, at the deal price, with
    -- their own recipe's cost and stock, sent to their own station (the bar).
    for dl in select * from jsonb_array_elements(deals) loop
      select mi.id, mi.name, mi.name_ar, mi.category into d
        from public.menu_items mi where mi.id = (dl ->> 'menu_item_id')::uuid;
      if d.id is null then continue; end if;
      n := n + 1;
      select coalesce(sum(u.qty * coalesce(u.unit_cost, 0)), 0),
             coalesce(sum(u.qty * coalesce(u.unit_cost, 0)) filter (where u.packaging), 0)
        into v_dcost, v_dpack
        from public.recipe_usage(d.id, '{}') u;
      insert into public.order_lines (order_id, menu_item_id, name, name_ar, category, qty, unit_price,
                                      line_total, unit_cost, packaging_cost, modifiers, note, sort)
      values (oid, d.id, d.name, d.name_ar, d.category, v_qty, (dl ->> 'price')::numeric,
              (dl ->> 'price')::numeric * v_qty, v_dcost, v_dpack, '[]',
              'Deal with ' || m.name || coalesce(' / عرض مع ' || m.name_ar, ''), n);
      v_total := v_total + (dl ->> 'price')::numeric * v_qty;
      cost_total := cost_total + v_dcost * v_qty;
      insert into public.stock_movements (item_id, qty, kind, order_id, created_by)
      select s.item_id, -sum(s.qty), 'sale', oid, auth.uid()
      from public.recipe_usage(d.id, '{}') u
      cross join lateral public.stock_usage(u.item_id, u.qty * v_qty) s
      group by s.item_id;
    end loop;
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
-- Data: the first deal. Talabat breakfast: Turkey Croissant + Spanish Latte for AED 10.
-- Fahad adds the other deals himself on More > Add-ons.
-------------------------------------------------------------------------------
do $$
declare
  g uuid;
  o uuid;
  latte uuid := (select id from public.menu_items where name = 'Spanish Latte' order by active desc, id limit 1);
  croissant uuid := (select id from public.menu_items where name = 'Turkey Croissant' order by active desc, id limit 1);
  talabat uuid := (select id from public.channels where code = 'talabat');
begin
  if latte is null or croissant is null or talabat is null
     or exists (select 1 from public.modifier_groups where name = 'Talabat coffee deal') then
    return;
  end if;
  insert into public.modifier_groups (name, name_ar, min_select, max_select, sort)
    values ('Talabat coffee deal', 'عرض القهوة طلبات', 0, 1, 100) returning id into g;
  insert into public.modifier_options (group_id, name, name_ar, price_delta, menu_item_id, channel_only, no_stock)
    values (g, 'Hot Spanish Latte', 'سبانش لاتيه حار', 0, latte, true, true) returning id into o;
  insert into public.modifier_option_prices (option_id, channel_id, price) values (o, talabat, 10);
  insert into public.menu_item_modifier_groups (menu_item_id, group_id) values (croissant, g)
    on conflict do nothing;
end $$;

commit;
