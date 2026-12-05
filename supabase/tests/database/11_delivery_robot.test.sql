-- Delivery robot: orders read from Talabat/Beanz/Falik on the shop tablet are placed once, on the
-- right channel at its prices, paid by 'app', sent to the stations and taken from stock; staff can
-- make the ones it wasn't sure about, and the names they matched are remembered.
-- Runs on a throwaway local database (`npm run test:db`). Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000ba1', 'owner11@test.local', '{"full_name":"Owner"}'),
  ('00000000-0000-0000-0000-000000000ba2', 'staff11@test.local', '{"full_name":"Staff"}');
update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-000000000ba1';
update public.channels set active = true where code in ('talabat', 'beanz');

insert into public.items (id, name, base_unit, unit_cost) values
  ('00000000-0000-0000-0000-000000000bb1', 'Test beans11', 'g', 0.10);
insert into public.menu_items (id, name, category, selling_price, station) values
  ('00000000-0000-0000-0000-000000000bc1', 'Test Latte11', 'Coffee11', 20, 'bar'),
  ('00000000-0000-0000-0000-000000000bc2', 'Test Gone11', 'Coffee11', 15, 'bar');
update public.menu_items set active = false where id = '00000000-0000-0000-0000-000000000bc2';
insert into public.recipe_lines (menu_item_id, item_id, quantity, packaging) values
  ('00000000-0000-0000-0000-000000000bc1', '00000000-0000-0000-0000-000000000bb1', 18, false);
insert into public.modifier_groups (id, name, max_select) values ('00000000-0000-0000-0000-000000000bd1', 'Test milk11', 1);
insert into public.modifier_options (id, group_id, name, price_delta) values
  ('00000000-0000-0000-0000-000000000be1', '00000000-0000-0000-0000-000000000bd1', 'Oat11', 3);
insert into public.menu_item_modifier_groups values ('00000000-0000-0000-0000-000000000bc1', '00000000-0000-0000-0000-000000000bd1');

-- What the app's server writes after reading two screens (one sure, one not).
insert into public.delivery_orders (id, channel_id, platform_ref, status, reasons, customer_name, platform_total, lines) values
  ('00000000-0000-0000-0000-000000000bf1', (select id from public.channels where code = 'talabat'), 'T-1001', 'review', '{}', 'Sara', 59,
   '[{"menu_item_id": "00000000-0000-0000-0000-000000000bc1", "qty": 2, "options": ["00000000-0000-0000-0000-000000000be1"], "note": "less ice"}]'),
  ('00000000-0000-0000-0000-000000000bf2', (select id from public.channels where code = 'talabat'), 'T-1002', 'review', '{item_unmatched}', null, 27.5,
   '[{"menu_item_id": null, "qty": 1, "options": []}]'),
  ('00000000-0000-0000-0000-000000000bf3', (select id from public.channels where code = 'beanz'), 'B-77', 'review', '{}', null, 0,
   '[{"menu_item_id": "00000000-0000-0000-0000-000000000bc1", "qty": 1, "options": [], "app_reward": true}]');

select ok(not has_function_privilege('anon', 'public.delivery_order_place(uuid, jsonb, jsonb)', 'execute'), 'signed-out visitors cannot place delivery orders');
select ok(not has_table_privilege('authenticated', 'public.robot_snapshots', 'select'), 'nobody signed in reads the screens table');

-------------------------------------------------------------------------------
-- The robot (service role, no user) places the sure one, twice = once
-------------------------------------------------------------------------------
create temp table placed (n int, r jsonb);
insert into placed select 1, public.delivery_order_place('00000000-0000-0000-0000-000000000bf1');
insert into placed select 2, public.delivery_order_place('00000000-0000-0000-0000-000000000bf1');

create function pg_temp.ord(ref text) returns public.orders language sql as $$
  select o.* from public.orders o join public.delivery_orders d on d.order_id = o.id where d.platform_ref = ref
$$;
select is((select count(*)::int from public.orders where client_ref = '00000000-0000-0000-0000-000000000bf1'), 1, 'placed once');
select is((select (r ->> 'duplicate')::boolean from placed where n = 2), true, 'second call gives back the same order');
select is((pg_temp.ord('T-1001')).channel_id, (select id from public.channels where code = 'talabat'), 'on the Talabat channel');
-- Talabat rule: 20 x 1.37 = 27.40 -> 27.50; oat 3 x 1.37 = 4.11 -> 4.50; (27.50 + 4.50) x 2 = 64
select is((pg_temp.ord('T-1001')).total, 64.00::numeric, 'at Talabat prices');
select is((pg_temp.ord('T-1001')).external_ref, 'Talabat #T-1001', 'carries the app order number');
select is((pg_temp.ord('T-1001')).customer_name, 'Sara', 'and the customer name');
select is((pg_temp.ord('T-1001')).staff_id, '00000000-0000-0000-0000-000000000ba1'::uuid, 'in the owner''s name');
select is((select string_agg(method || ' ' || amount, ',') from public.payments where order_id = (pg_temp.ord('T-1001')).id),
          'app 64.00', 'paid by app, the full total');
select is((select station from public.order_lines where order_id = (pg_temp.ord('T-1001')).id), 'bar', 'goes to the bar screen');
select is((select note from public.order_lines where order_id = (pg_temp.ord('T-1001')).id), 'less ice', 'with the customer''s note');
select is((select -sum(qty) from public.stock_movements where order_id = (pg_temp.ord('T-1001')).id), 36::numeric, '36 g beans out of stock');
select is((select status from public.delivery_orders where platform_ref = 'T-1001'), 'placed', 'marked placed');

-- An order with a line it couldn't match is never placed by the robot.
select throws_ok($$ select public.delivery_order_place('00000000-0000-0000-0000-000000000bf2') $$,
  'P0001', 'unmatched_line', 'robot cannot place an unmatched line');

-- Beanz reward drink: AED 0, no payment.
select lives_ok($$ select public.delivery_order_place('00000000-0000-0000-0000-000000000bf3') $$, 'Beanz reward order placed');
select is((pg_temp.ord('B-77')).total, 0.00::numeric, 'Beanz reward drink at AED 0');
select is((select free_kind from public.order_lines where order_id = (pg_temp.ord('B-77')).id), 'app', 'marked as an app reward');

-------------------------------------------------------------------------------
-- Staff check the unsure one: an item switched off here is still recorded; names remembered
-------------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000ba2', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$ select public.delivery_order_place('00000000-0000-0000-0000-000000000bf2',
  '[{"menu_item_id": "00000000-0000-0000-0000-000000000bc2", "qty": 1, "options": []}]',
  '[{"kind": "item", "source": "gone latte", "menu_item_id": "00000000-0000-0000-0000-000000000bc2"},
    {"kind": "note", "source": "no sugar"}]') $$, 'staff make the checked order');
select is((select count(*)::int from public.delivery_aliases), 2, 'two names remembered');
select is((select menu_item_id from public.delivery_aliases where source = 'gone latte'), '00000000-0000-0000-0000-000000000bc2'::uuid, 'the item name');
select is((select handled_by from public.delivery_orders where platform_ref = 'T-1002'), '00000000-0000-0000-0000-000000000ba2'::uuid, 'who checked it');
select throws_ok($$ insert into public.delivery_orders (channel_id, platform_ref) values ((select id from public.channels limit 1), 'X') $$,
  '42501', null, 'staff cannot write delivery orders directly');
reset role;

select is((pg_temp.ord('T-1002')).staff_id, '00000000-0000-0000-0000-000000000ba2'::uuid, 'made in the staff member''s name');
select is((pg_temp.ord('T-1002')).total, 21.00::numeric, 'switched-off item still recorded: 15 x 1.37 = 20.55 -> 21');

-- The same app order number again is refused by the table (one row per app order).
select throws_ok($$ insert into public.delivery_orders (channel_id, platform_ref) values ((select id from public.channels where code = 'talabat'), 'T-1001') $$,
  '23505', null, 'one row per app order number');

select * from finish();
rollback;
