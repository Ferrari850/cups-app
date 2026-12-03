-- Dine-in ordering by QR: a table order waits at the POS; the POS places it with the table order's
-- id as client_ref, which tags the order with the table, marks the table order accepted, adds the
-- customer's stamps, and can never make a second order.
-- Runs on a throwaway local database (`npm run test:db`). Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000006a1', 'cashier6@test.local', '{"full_name":"Cashier"}');
update public.profiles set role = 'staff' where id = '00000000-0000-0000-0000-0000000006a1';
update public.cafe_settings set loyalty_enabled = true, stamp_categories = array['Test Coffee6'];

insert into public.menu_items (id, name, category, selling_price) values
  ('00000000-0000-0000-0000-0000000006c1', 'Test Latte6', 'Test Coffee6', 18);
insert into public.dining_tables (id, label, token) values
  ('00000000-0000-0000-0000-0000000006d1', '7', 'test-table-seven-6');

-- What the app's server writes when a customer sends an order from table 7.
insert into public.table_orders (id, table_id, table_label, lines, total, phone) values
  ('00000000-0000-0000-0000-0000000006e1', '00000000-0000-0000-0000-0000000006d1', '7',
   '[{"menu_item_id": "00000000-0000-0000-0000-0000000006c1", "qty": 2, "options": []}]', 36, '971500000606'),
  ('00000000-0000-0000-0000-0000000006e2', '00000000-0000-0000-0000-0000000006d1', '7',
   '[{"menu_item_id": "00000000-0000-0000-0000-0000000006c1", "qty": 1, "options": []}]', 18, null);

select is((select token from public.dining_tables where label = '7'), 'test-table-seven-6', 'table keeps its QR token');
with x as (insert into public.dining_tables (label) values ('Test terrace 6') returning token)
select ok((select length(token) >= 16 from x), 'a new table gets a random QR token by itself');

-- The cashier opens table 7's order in the POS and takes the payment.
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000006a1', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select count(*)::int from public.table_orders where status = 'pending' and table_label = '7'), 2, 'staff see the waiting table orders');

create temp table placed (n int, r jsonb);
insert into placed select 1, public.place_order(jsonb_build_object(
  'channel_id', (select id from public.channels where code = 'walk_in'),
  'client_ref', '00000000-0000-0000-0000-0000000006e1',
  'loyalty_phone', '971500000606',
  'lines', jsonb_build_array(jsonb_build_object('menu_item_id', '00000000-0000-0000-0000-0000000006c1', 'qty', 2, 'options', '[]'::jsonb)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'amount', 36))));
-- Opened again on a second till: the same order comes back, no second sale.
insert into placed select 2, public.place_order(jsonb_build_object(
  'channel_id', (select id from public.channels where code = 'walk_in'),
  'client_ref', '00000000-0000-0000-0000-0000000006e1',
  'lines', jsonb_build_array(jsonb_build_object('menu_item_id', '00000000-0000-0000-0000-0000000006c1', 'qty', 2, 'options', '[]'::jsonb)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'amount', 36))));

-- A normal sale at the counter.
insert into placed select 3, public.place_order(jsonb_build_object(
  'channel_id', (select id from public.channels where code = 'walk_in'),
  'client_ref', gen_random_uuid(),
  'lines', jsonb_build_array(jsonb_build_object('menu_item_id', '00000000-0000-0000-0000-0000000006c1', 'qty', 1, 'options', '[]'::jsonb)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 18))));

-- The other one was a mistake: declined.
select lives_ok($$ select public.decline_table_order('00000000-0000-0000-0000-0000000006e2') $$, 'a cashier can decline a table order');
select throws_ok($$ insert into public.table_orders (table_label, lines, total) values ('7', '[]', 0) $$, '42501', null,
  'staff cannot write table orders directly');
select throws_ok($$ insert into public.dining_tables (label) values ('Test staff 6') $$, '42501', null,
  'staff cannot add tables');
reset role;

select is((select (r ->> 'duplicate')::boolean from placed where n = 2), true, 'second open returns the same order');
select is((select count(*)::int from public.orders where client_ref = '00000000-0000-0000-0000-0000000006e1'), 1, 'only one order made');

select is((select table_no from public.orders where id = (select (r ->> 'id')::uuid from placed where n = 1)), '7', 'the order carries the table number');
select is((select status from public.table_orders where id = '00000000-0000-0000-0000-0000000006e1'), 'accepted', 'table order accepted');
select is((select order_id from public.table_orders where id = '00000000-0000-0000-0000-0000000006e1'),
          (select (r ->> 'id')::uuid from placed where n = 1), 'table order linked to its order');
select is((select handled_by from public.table_orders where id = '00000000-0000-0000-0000-0000000006e1'),
          '00000000-0000-0000-0000-0000000006a1'::uuid, 'and to the cashier who took it');
select is((select status from public.table_orders where id = '00000000-0000-0000-0000-0000000006e2'), 'declined', 'declined one is declined');
select is((select stamps from public.customers where phone = '971500000606'), 2, 'the customer''s phone joined the stamp card with 2 stamps');

-- A normal POS sale is not touched.
select is((select table_no from public.orders where id = (select (r ->> 'id')::uuid from placed where n = 3)), null, 'other sales have no table');

-- Best sellers for the table menu: only the server (service role) may ask.
select is((select sold from public.popular_menu_items(30) where menu_item_id = '00000000-0000-0000-0000-0000000006c1'), 3::bigint,
          'best sellers count the cups sold');
select ok(not has_function_privilege('authenticated', 'public.popular_menu_items(integer)', 'execute'), 'staff cannot call popular_menu_items');
select ok(not has_function_privilege('anon', 'public.decline_table_order(uuid)', 'execute'), 'signed-out visitors cannot decline');

select * from finish();
rollback;
