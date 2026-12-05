-- Drive-thru ordering by QR code, the same way as tables (0016).
--
--   * A QR spot is now a table or a drive-thru spot (dining_tables.kind). A drive-thru spot can be
--     the lane, a menu board or a parking spot ("1", "Lane 1"). Each has its own random link.
--   * A customer who scans a drive-thru code sees the menu at drive-thru prices, adds their car
--     plate (and colour), and sends the order. It waits at the POS like a table order.
--   * When the order is placed (by the cashier, or by itself once paid online), it is a drive-thru
--     sale with the car plate, colour and the spot, instead of a table number.
--
-- place_order is not changed. Applied automatically by the "Database update" workflow on merge.
begin;

alter table public.dining_tables add column if not exists kind text not null default 'table';
do $$ begin
  alter table public.dining_tables add constraint dining_tables_kind_check check (kind in ('table', 'drive_thru'));
exception when duplicate_object then null; end $$;
-- Table 1 and drive-thru spot 1 can both exist.
drop index if exists public.dining_tables_label;
create unique index if not exists dining_tables_kind_label on public.dining_tables (kind, lower(trim(label)));

alter table public.table_orders add column if not exists kind text not null default 'table';
do $$ begin
  alter table public.table_orders add constraint table_orders_kind_check check (kind in ('table', 'drive_thru'));
exception when duplicate_object then null; end $$;
alter table public.table_orders add column if not exists channel_id uuid references public.channels (id) on delete set null;
alter table public.table_orders add column if not exists car_plate text;
alter table public.table_orders add column if not exists car_color text;

-------------------------------------------------------------------------------
-- An order placed from a QR order: a table gets the table number, a drive-thru order the car
-- and the spot (when the POS didn't already fill them in).
-------------------------------------------------------------------------------
create or replace function public.order_from_table()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  q public.table_orders;
begin
  if new.client_ref is null then return new; end if;
  select * into q from public.table_orders where id = new.client_ref;
  if q.id is null then return new; end if;
  if q.kind = 'drive_thru' then
    new.car_plate := coalesce(nullif(trim(new.car_plate), ''), q.car_plate);
    new.car_color := coalesce(nullif(trim(new.car_color), ''), q.car_color);
    new.parking_spot := coalesce(nullif(trim(new.parking_spot), ''), q.table_label);
  elsif new.table_no is null then
    new.table_no := q.table_label;
  end if;
  return new;
end $$;
revoke all on function public.order_from_table() from public, anon, authenticated;

-------------------------------------------------------------------------------
-- Paid online (0017): placed on the order's own channel (drive-thru for a drive-thru order),
-- with the car details.
-------------------------------------------------------------------------------
create or replace function public.table_order_paid(p_id uuid, p_ref text, p_amount numeric)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  o public.table_orders;
  ch uuid;
  v_owner uuid;
  v_lines jsonb;
  r jsonb;
begin
  select * into o from public.table_orders where id = p_id for update;
  if o.id is null then raise exception 'not_found'; end if;
  if o.payment_ref is distinct from p_ref or p_ref is null then raise exception 'wrong_payment'; end if;
  if o.order_id is not null then return jsonb_build_object('id', o.order_id, 'duplicate', true); end if;
  if o.paid_at is null then
    update public.table_orders set paid_at = now(), paid_amount = p_amount where id = p_id;
  end if;
  if o.status = 'pending' and o.problem is not null then
    return jsonb_build_object('problem', o.problem);   -- already tried; waiting for staff
  end if;

  if o.channel_id is not null then
    select id into ch from public.channels where id = o.channel_id and active;
  end if;
  if ch is null and o.kind = 'drive_thru' then
    select id into ch from public.channels where code = 'drive_thru' and active;
    if ch is null then
      select id into ch from public.channels where active and needs_car and not is_app order by sort limit 1;
    end if;
  end if;
  if ch is null then
    select id into ch from public.channels where code = 'walk_in' and active;
  end if;
  if ch is null then
    select id into ch from public.channels where active and not needs_car and not is_app order by sort limit 1;
  end if;
  -- The sale is made in the owner's name, like a sale at the POS (place_order needs a staff member).
  select id into v_owner from public.profiles where role = 'owner' and active order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  select coalesce(jsonb_agg(jsonb_build_object(
           'menu_item_id', l -> 'menu_item_id', 'qty', l -> 'qty', 'options', coalesce(l -> 'options', '[]'::jsonb),
           'note', l -> 'note', 'unit_price', l -> 'unit_price')), '[]'::jsonb)
    into v_lines
    from jsonb_array_elements(o.lines) l;

  begin
    r := public.place_order(jsonb_build_object(
      'channel_id', ch,
      'client_ref', o.id,
      'offline', true,            -- already paid: record it at the prices the customer paid
      'lines', v_lines,
      'payments', jsonb_build_array(jsonb_build_object('method', 'app', 'amount', p_amount)),
      'loyalty_phone', o.phone,
      'notes', o.note,
      'car_plate', o.car_plate,
      'car_color', o.car_color,
      'parking_spot', case when o.kind = 'drive_thru' then o.table_label end,
      'external_ref', 'Ziina ' || right(p_ref, 8)));
  exception when others then
    update public.table_orders set status = 'pending', problem = left(sqlerrm, 200) where id = p_id;
    perform public.notify_managers('table_order', 'table_order_paid_problem',
      case when o.kind = 'drive_thru' then 'Drive-thru ' else 'Table ' end || o.table_label || ': ' || left(sqlerrm, 120), '/pos');
    return jsonb_build_object('problem', sqlerrm);
  end;
  update public.table_orders set problem = null where id = p_id;
  return r;
end $$;
revoke all on function public.table_order_paid(uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.table_order_paid(uuid, text, numeric) to service_role;

commit;
