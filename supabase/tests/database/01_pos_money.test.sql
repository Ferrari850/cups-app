-- Money checks on the real database functions: prices, VAT, refunds and the cash drawer.
-- Runs on a throwaway local database (`npm run test:db`, and on GitHub before every update).
-- Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

-------------------------------------------------------------------------------
-- Fixtures (as the database owner)
-------------------------------------------------------------------------------
-- The first account becomes the owner; then a manager and a cashier.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@test.local',   '{"full_name":"Owner"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'manager@test.local', '{"full_name":"Manager"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'cashier@test.local', '{"full_name":"Cashier"}');
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000000a2';

-- Stock items with costs from invoices (ex VAT): milk 0.005 AED/ml, beans 0.10 AED/g, oat 0.012 AED/ml.
insert into public.items (id, name, base_unit, unit_cost) values
  ('00000000-0000-0000-0000-0000000000b1', 'Milk', 'ml', 0.005),
  ('00000000-0000-0000-0000-0000000000b2', 'Coffee beans', 'g', 0.10),
  ('00000000-0000-0000-0000-0000000000b3', 'Oat milk', 'ml', 0.012);

-- Latte 21 AED (recipe: 200 ml milk + 18 g beans = 1.00 + 1.80 = 2.80 cost); Croissant 12.50 AED.
insert into public.menu_items (id, name, category, selling_price) values
  ('00000000-0000-0000-0000-0000000000c1', 'Latte', 'Coffee', 21),
  ('00000000-0000-0000-0000-0000000000c2', 'Croissant', 'Bakery', 12.5),
  ('00000000-0000-0000-0000-0000000000c3', 'No price yet', 'Coffee', null);
insert into public.recipe_lines (menu_item_id, item_id, quantity) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 200),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b2', 18);

-- Add-on: Oat milk +3 AED, uses 200 ml oat milk.
insert into public.modifier_groups (id, name, max_select) values ('00000000-0000-0000-0000-0000000000d1', 'Milk', 1);
insert into public.modifier_options (id, group_id, name, price_delta, item_id, quantity) values
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1', 'Oat', 3, '00000000-0000-0000-0000-0000000000b3', 200),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000d1', 'Almond', 3, null, null);
insert into public.menu_item_modifier_groups values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1');

-- Channels come from the migration. Croissant has a fixed Talabat price of 16.
insert into public.channel_prices (menu_item_id, channel_id, price)
select '00000000-0000-0000-0000-0000000000c2', id, 16 from public.channels where code = 'talabat';

-- Helpers for this test only.
create function pg_temp.act_as(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', case who when 'owner' then '00000000-0000-0000-0000-0000000000a1'
                    when 'manager' then '00000000-0000-0000-0000-0000000000a2'
                    else '00000000-0000-0000-0000-0000000000a3' end,
    'role', 'authenticated')::text, true);
end $$;
create function pg_temp.ch(code text) returns uuid language sql as $$ select id from public.channels c where c.code = $1 $$;
-- Order JSON: lines as [[item, qty, [options]]], payments as [[method, amount]].
create function pg_temp.order_json(channel text, lines jsonb, payments jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'channel_id', pg_temp.ch(channel),
    'lines', (select jsonb_agg(jsonb_build_object('menu_item_id', l ->> 0, 'qty', (l ->> 1)::int, 'options', coalesce(l -> 2, '[]'))) from jsonb_array_elements(lines) l),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('method', p ->> 0, 'amount', (p ->> 1)::numeric)), '[]') from jsonb_array_elements(payments) p))
$$;
create temp table placed (label text primary key, id uuid, total numeric);
grant all on placed to authenticated;
create function pg_temp.sell(label text, channel text, lines jsonb, payments jsonb) returns numeric language plpgsql as $$
declare r jsonb;
begin
  r := public.place_order(pg_temp.order_json(channel, lines, payments));
  insert into placed values (label, (r ->> 'id')::uuid, (r ->> 'total')::numeric);
  return (r ->> 'total')::numeric;
end $$;

-------------------------------------------------------------------------------
-- 1. Platform prices: the same table as tests/unit/prices.test.ts (the till must agree with the database)
-------------------------------------------------------------------------------
select is(public.channel_price(base, mult, step), expected,
          format('channel_price(%s x %s, step %s) = %s', base, mult, step, expected))
from (values (18::numeric, 1::numeric, 0::numeric, 18::numeric), (21, 1, 0, 21), (18, 1.37, 0.5, 25),
             (18, 1.185, 0.5, 21.5), (10, 1.37, 0.5, 14), (20, 1, 0.5, 20), (12.5, 1.2, 0.5, 15),
             (3, 1.1, 0.5, 3.5), (7.35, 1, 0, 7.35), (9.99, 1.05, 0, 10.49), (0, 1.37, 0.5, 0)) t(base, mult, step, expected);
select is(public.channel_price(null, 1.37, 0.5), null, 'no menu price -> no channel price');

-------------------------------------------------------------------------------
-- 2. Cash drawer opens; selling as the cashier
-------------------------------------------------------------------------------
select pg_temp.act_as('cashier');
set local role authenticated;

select isnt(public.open_register(200), null, 'cashier opens the drawer with 200 AED');
select throws_ok($$ select public.open_register(50) $$, 'P0001', 'register_already_open', 'only one drawer can be open');

-- Walk-in: 2 lattes with oat (21 + 3 = 24 each) = 48, paid 20 cash + 28 card.
select is(pg_temp.sell('split', 'walk_in', '[["00000000-0000-0000-0000-0000000000c1", 2, ["00000000-0000-0000-0000-0000000000d2"]]]', '[["cash", 20], ["card", 28]]'),
          48::numeric, 'walk-in: 2 x (latte 21 + oat 3) = 48');
-- Walk-in latte paid cash.
select is(pg_temp.sell('cash', 'walk_in', '[["00000000-0000-0000-0000-0000000000c1", 1]]', '[["cash", 21]]'), 21::numeric, 'walk-in latte = 21');
-- Croissant paid by card: 12.50.
select is(pg_temp.sell('card', 'walk_in', '[["00000000-0000-0000-0000-0000000000c2", 1]]', '[["card", 12.5]]'), 12.5::numeric, 'croissant = 12.50');
-- Talabat: latte 21 x 1.37 = 28.77 -> 29.00, oat 3 x 1.37 = 4.11 -> 4.50, croissant fixed 16 => 49.50
select is(pg_temp.sell('talabat', 'talabat', '[["00000000-0000-0000-0000-0000000000c1", 1, ["00000000-0000-0000-0000-0000000000d2"]], ["00000000-0000-0000-0000-0000000000c2", 1]]', '[["app", 49.5]]'),
          49.5::numeric, 'Talabat: latte 29.00 + oat 4.50 + croissant fixed 16.00 = 49.50');
-- Beanz (8.5% commission), latte at menu price.
select is(pg_temp.sell('beanz', 'beanz', '[["00000000-0000-0000-0000-0000000000c1", 1]]', '[["app", 21]]'), 21::numeric, 'Beanz latte = 21');

-- The till cannot set its own price: the database works it out and payment must match it.
select throws_like($$ select public.place_order(pg_temp.order_json('walk_in', '[["00000000-0000-0000-0000-0000000000c1", 1]]', '[["cash", 20]]')) $$,
                   'payment_mismatch%', 'paying 20 for a 21 latte is refused');
select throws_like($$ select public.place_order(pg_temp.order_json('walk_in', '[["00000000-0000-0000-0000-0000000000c1", 1]]', '[["cash", 25]]')) $$,
                   'payment_mismatch%', 'overpaying is refused too (change is given on the till, not recorded)');
select throws_like($$ select public.place_order(pg_temp.order_json('walk_in', '[["00000000-0000-0000-0000-0000000000c3", 1]]', '[["cash", 1]]')) $$,
                   'no_price%', 'an item without a price cannot be sold');
select throws_ok($$ select public.place_order(pg_temp.order_json('walk_in', '[["00000000-0000-0000-0000-0000000000c1", 1, ["00000000-0000-0000-0000-0000000000d2", "00000000-0000-0000-0000-0000000000d3"]]]', '[["cash", 27]]')) $$,
                 'P0001', 'too_many_options', 'two milks on one latte are refused');
select throws_ok($$ select public.place_order(pg_temp.order_json('walk_in', '[["00000000-0000-0000-0000-0000000000c1", 1]]', '[["cash", -21]]')) $$,
                 'P0001', 'bad_payment', 'negative payments are refused');
select throws_ok($$ select public.place_order(pg_temp.order_json('walk_in', '[["00000000-0000-0000-0000-0000000000c1", 0]]', '[["cash", 0.01]]')) $$,
                 'P0001', 'bad_quantity', 'quantity 0 is refused');

reset role;

-------------------------------------------------------------------------------
-- 3. VAT (5%, included in menu prices), cost and commission saved on each order
-------------------------------------------------------------------------------
select is((select o.vat from public.orders o join placed p using (id) where p.label = 'cash'), 1.00::numeric, 'VAT in 21.00 = 1.00');
select is((select o.vat from public.orders o join placed p using (id) where p.label = 'split'), 2.29::numeric, 'VAT in 48.00 = 2.29');
select is((select o.vat from public.orders o join placed p using (id) where p.label = 'card'), 0.60::numeric, 'VAT in 12.50 = 0.60');
select is((select o.vat from public.orders o join placed p using (id) where p.label = 'talabat'), 2.36::numeric, 'VAT in 49.50 = 2.36');
select is((select sum(l.line_total) from public.order_lines l join placed p on p.id = l.order_id where p.label = 'talabat'), 49.5::numeric, 'Talabat lines add up to the total');
select is((select o.cost from public.orders o join placed p using (id) where p.label = 'cash'), 2.8::numeric, 'latte cost = 200 ml milk + 18 g beans = 2.80');
select is((select o.cost from public.orders o join placed p using (id) where p.label = 'split'), 2 * (2.8 + 2.4), 'oat lattes cost 2 x (2.80 + 2.40 oat)');
select is((select o.commission from public.orders o join placed p using (id) where p.label = 'beanz'), 1.79::numeric, 'Beanz commission 8.5% of 21 = 1.79');
select is((select -sum(m.qty) from public.stock_movements m join placed p on p.id = m.order_id where p.label = 'split' and m.item_id = '00000000-0000-0000-0000-0000000000b3'),
          400::numeric, '2 oat lattes take 400 ml oat milk out of stock');

-------------------------------------------------------------------------------
-- 4. Refunds: need a manager; money goes back the way it came; once only
-------------------------------------------------------------------------------
select pg_temp.act_as('manager');
set local role authenticated;
select lives_ok($$ select public.set_my_pin('4321') $$, 'manager sets a refund PIN');

select pg_temp.act_as('cashier');
select throws_ok($$ select public.refund_order((select id from placed where label = 'cash'), null, 'test', true) $$,
                 'P0001', 'manager_pin_required', 'a cashier cannot refund without a manager PIN');
select throws_ok($$ select public.refund_order((select id from placed where label = 'cash'), '0000', 'test', true) $$,
                 'P0001', 'manager_pin_required', 'a wrong PIN is refused');
select lives_ok($$ select public.refund_order((select id from placed where label = 'cash'), '4321', 'wrong drink', true) $$,
                'the manager PIN approves the refund on the cashier''s tablet');
select throws_ok($$ select public.refund_order((select id from placed where label = 'cash'), '4321', 'again', true) $$,
                 'P0001', 'already_refunded', 'an order cannot be refunded twice');
select pg_temp.act_as('manager');
select lives_ok($$ select public.refund_order((select id from placed where label = 'split'), null, 'spilled', false) $$,
                'a signed-in manager refunds without a PIN');
reset role;

select is((select status::text from public.orders o join placed p using (id) where p.label = 'cash'), 'cancelled', 'refunded order is cancelled');
select is((select refunded from public.orders o join placed p using (id) where p.label = 'cash'), 21::numeric, 'refunded amount = order total');
select is((select approved_by from public.payments y join placed p on p.id = y.order_id where p.label = 'cash' and y.amount < 0),
          '00000000-0000-0000-0000-0000000000a2'::uuid, 'the refund records which manager approved it');
select results_eq($$ select y.method, y.amount from public.payments y join placed p on p.id = y.order_id
                     where p.label = 'split' and y.amount < 0 order by y.method $$,
                  $$ values ('card'::text, -28::numeric), ('cash', -20) $$,
                  'split refund: 20 back in cash and 28 back to card');
select is((select coalesce(sum(m.qty), 0) from public.stock_movements m join placed p on p.id = m.order_id where p.label = 'cash'),
          0::numeric, 'refund with restock puts the stock back');
select ok((select sum(m.qty) < 0 from public.stock_movements m join placed p on p.id = m.order_id where p.label = 'split'),
          'refund without restock (spilled) leaves the stock out');

-- Finance report: sales counted on the sale date, refunds on the refund date, VAT on both.
select pg_temp.act_as('manager');
set local role authenticated;
create temp table rep as select public.finance_report(current_date - 1, current_date + 1) as r;
reset role;
select is((select (r -> 'sales' ->> 'gross')::numeric from rep), 152::numeric, 'finance: gross sales 48 + 21 + 12.50 + 49.50 + 21 = 152');
select is((select (r -> 'sales' ->> 'vat')::numeric from rep), 7.25::numeric, 'finance: output VAT 2.29 + 1.00 + 0.60 + 2.36 + 1.00 = 7.25');
select is((select (r -> 'refunds' ->> 'gross')::numeric from rep), 69::numeric, 'finance: refunds 21 + 48 = 69');
select is((select (r -> 'refunds' ->> 'vat')::numeric from rep), 3.29::numeric, 'finance: refunded VAT 1.00 + 2.29 = 3.29');
select is((select (r ->> 'cogs')::numeric from rep), 2.8 + 2.4 + 2.8, 'finance: cost of goods only counts orders not refunded');
select pg_temp.act_as('cashier');
set local role authenticated;
select throws_ok($$ select public.finance_report(current_date, current_date) $$, 'P0001', 'Managers only', 'staff cannot see finance');

-------------------------------------------------------------------------------
-- 5. Closing the drawer: expected cash = opening + cash in - cash refunded
-------------------------------------------------------------------------------
-- 200 opening + 20 (split cash) + 21 (cash latte) - 21 (refund) - 20 (split refund) = 200
select is(public.close_register(199.5, 'short 50 fils'), -0.5::numeric, 'counted 199.50 vs expected 200.00: 0.50 short');
reset role;
select is((select expected_cash from public.registers order by opened_at desc limit 1), 200::numeric, 'expected cash saved as 200.00');
select is((select counted_cash from public.registers order by opened_at desc limit 1), 199.5::numeric, 'counted cash saved');
select ok((select closed_at is not null from public.registers order by opened_at desc limit 1), 'drawer is closed');
select pg_temp.act_as('cashier');
set local role authenticated;
select throws_ok($$ select public.close_register(0, null) $$, 'P0001', 'no_open_register', 'cannot close a drawer twice');
reset role;

select * from finish();
rollback;
