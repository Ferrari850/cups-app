-- Drive-thru ordering by QR (0023): a drive-thru spot has its own QR code; its order becomes a
-- drive-thru sale with the car plate, colour and the spot (no table number), whether the cashier
-- places it or it is paid online.
-- Runs on a throwaway local database (`npm run test:db`). Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000011a1', 'owner11@test.local', '{"full_name":"Owner"}');
update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-0000000011a1';

insert into public.menu_items (id, name, category, selling_price) values
  ('00000000-0000-0000-0000-0000000011c1', 'Test Latte11', 'Test Coffee11', 18);

-- Table 1 and drive-thru 1 can both exist; two drive-thru 1s can't.
insert into public.dining_tables (id, label, kind) values
  ('00000000-0000-0000-0000-0000000011d1', 'T11', 'table'),
  ('00000000-0000-0000-0000-0000000011d2', 'T11', 'drive_thru');
select throws_ok($$ insert into public.dining_tables (label, kind) values ('t11', 'drive_thru') $$, '23505', null,
  'a drive-thru spot name is used once');
select throws_ok($$ insert into public.dining_tables (label, kind) values ('X11', 'boat') $$, '23514', null,
  'only tables and drive-thru spots');

insert into public.table_orders (id, table_id, table_label, kind, channel_id, car_plate, car_color, lines, total, status, pay_method, payment_ref) values
  ('00000000-0000-0000-0000-0000000011e1', '00000000-0000-0000-0000-0000000011d2', 'T11', 'drive_thru',
   (select id from public.channels where code = 'drive_thru'), 'DXB A 11111', 'White',
   '[{"menu_item_id": "00000000-0000-0000-0000-0000000011c1", "qty": 1, "options": []}]', 18, 'pending', 'counter', null),
  ('00000000-0000-0000-0000-0000000011e2', '00000000-0000-0000-0000-0000000011d2', 'T11', 'drive_thru',
   (select id from public.channels where code = 'drive_thru'), 'DXB B 22222', null,
   '[{"menu_item_id": "00000000-0000-0000-0000-0000000011c1", "qty": 2, "options": [], "unit_price": 18}]', 36, 'unpaid', 'online', 'zi_test_drive_11');

-- The cashier opens the first one in the POS (drive-thru channel, car filled in by the POS) and takes the payment.
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000011a1', 'role', 'authenticated')::text, true);
create temp table placed (n int, r jsonb);
insert into placed select 1, public.place_order(jsonb_build_object(
  'channel_id', (select id from public.channels where code = 'drive_thru'),
  'client_ref', '00000000-0000-0000-0000-0000000011e1',
  'car_plate', 'DXB A 11111', 'car_color', 'White', 'parking_spot', 'T11',
  'lines', jsonb_build_array(jsonb_build_object('menu_item_id', '00000000-0000-0000-0000-0000000011c1', 'qty', 1, 'options', '[]'::jsonb)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'amount', 18))));

select is((select table_no from public.orders where client_ref = '00000000-0000-0000-0000-0000000011e1'), null, 'a drive-thru order gets no table number');
select is((select car_plate || ' / ' || parking_spot from public.orders where client_ref = '00000000-0000-0000-0000-0000000011e1'),
          'DXB A 11111 / T11', 'it keeps the car and the spot');
select is((select status from public.table_orders where id = '00000000-0000-0000-0000-0000000011e1'), 'accepted', 'the QR order is accepted');

-- The second one is paid online: placed by itself on the drive-thru channel with the car.
insert into placed select 2, public.table_order_paid('00000000-0000-0000-0000-0000000011e2', 'zi_test_drive_11', 36);
select is((select c.code from public.orders o join public.channels c on c.id = o.channel_id where o.client_ref = '00000000-0000-0000-0000-0000000011e2'),
          'drive_thru', 'paid online: a drive-thru sale');
select is((select car_plate || ' / ' || parking_spot from public.orders where client_ref = '00000000-0000-0000-0000-0000000011e2'),
          'DXB B 22222 / T11', 'with the customer''s car and the spot');
select is((select table_no from public.orders where client_ref = '00000000-0000-0000-0000-0000000011e2'), null, 'and no table number');

-- A table order still gets its table number.
insert into public.table_orders (id, table_id, table_label, lines, total) values
  ('00000000-0000-0000-0000-0000000011e3', '00000000-0000-0000-0000-0000000011d1', 'T11',
   '[{"menu_item_id": "00000000-0000-0000-0000-0000000011c1", "qty": 1, "options": []}]', 18);
insert into placed select 3, public.place_order(jsonb_build_object(
  'channel_id', (select id from public.channels where code = 'walk_in'),
  'client_ref', '00000000-0000-0000-0000-0000000011e3',
  'lines', jsonb_build_array(jsonb_build_object('menu_item_id', '00000000-0000-0000-0000-0000000011c1', 'qty', 1, 'options', '[]'::jsonb)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 18))));
select is((select table_no from public.orders where client_ref = '00000000-0000-0000-0000-0000000011e3'), 'T11', 'table orders keep the table number');

select * from finish();
rollback;
