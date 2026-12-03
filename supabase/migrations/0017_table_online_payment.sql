-- Table orders paid online with Ziina.
--
--   * The customer picks "Pay now" on the table menu. The order is saved as 'unpaid' (not shown at
--     the POS) and they pay on Ziina's page (Apple Pay, Google Pay, card).
--   * The app's server asks Ziina whether the payment completed (when the customer comes back, when
--     Ziina's webhook calls, and every few minutes as a backup). Only then it calls
--     table_order_paid(), which places the order straight away: it goes to the bar and kitchen with
--     the table number, no cashier needed, and the customer's stamps are added.
--   * The sale is recorded with payment method 'app' (paid online, not in the card machine or the
--     cash drawer), at the prices the customer saw and paid (place_order's "already paid" mode, the
--     same one the POS uses for orders taken offline).
--   * If the order can't be placed (e.g. the item was deleted), it stays on the POS marked "paid
--     online" with the reason, and the owner and managers get a notification.
--   * "Pay at the counter" works as before.
--
-- Applied automatically by the "Database update" workflow on merge.
begin;

alter table public.table_orders drop constraint if exists table_orders_status_check;
alter table public.table_orders add constraint table_orders_status_check
  check (status in ('unpaid', 'pending', 'accepted', 'declined'));
alter table public.table_orders add column if not exists pay_method text not null default 'counter';
do $$ begin
  alter table public.table_orders add constraint table_orders_pay_method_check check (pay_method in ('counter', 'online'));
exception when duplicate_object then null; end $$;
alter table public.table_orders add column if not exists payment_ref text;     -- Ziina payment intent id
alter table public.table_orders add column if not exists payment_url text;     -- Ziina's payment page, to try again
alter table public.table_orders add column if not exists paid_amount numeric(10, 2);
alter table public.table_orders add column if not exists paid_at timestamptz;
alter table public.table_orders add column if not exists problem text;         -- paid, but not placed: why
create unique index if not exists table_orders_payment_ref on public.table_orders (payment_ref) where payment_ref is not null;
create index if not exists table_orders_unpaid on public.table_orders (created_at) where status = 'unpaid';

alter table public.cafe_settings add column if not exists online_payment boolean not null default true;

-------------------------------------------------------------------------------
-- Ziina confirmed the payment: place the order. Server only (service role), after the app's
-- server checked the payment with Ziina itself. Safe to call twice.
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

  select id into ch from public.channels where code = 'walk_in' and active;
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
      'external_ref', 'Ziina ' || right(p_ref, 8)));
  exception when others then
    update public.table_orders set status = 'pending', problem = left(sqlerrm, 200) where id = p_id;
    perform public.notify_managers('table_order', 'table_order_paid_problem',
      'Table ' || o.table_label || ': ' || left(sqlerrm, 120), '/pos');
    return jsonb_build_object('problem', sqlerrm);
  end;
  update public.table_orders set problem = null where id = p_id;
  return r;
end $$;
revoke all on function public.table_order_paid(uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.table_order_paid(uuid, text, numeric) to service_role;

commit;
