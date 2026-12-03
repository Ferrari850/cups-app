-- Table orders paid online with Ziina: once the app's server confirmed the payment with Ziina,
-- table_order_paid() places the order by itself (no cashier), at the prices the customer paid,
-- recorded as paid by 'app', with the table number and the customer's stamps. Never twice.
-- Runs on a throwaway local database (`npm run test:db`). Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000007a1', 'owner7@test.local', '{"full_name":"Owner"}');
update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-0000000007a1';
update public.cafe_settings set loyalty_enabled = true, stamp_categories = array['Test Coffee7'];

insert into public.menu_items (id, name, category, selling_price) values
  ('00000000-0000-0000-0000-0000000007c1', 'Test Latte7', 'Test Coffee7', 20),
  ('00000000-0000-0000-0000-0000000007c2', 'Test Gone7', 'Test Coffee7', 15);
insert into public.dining_tables (id, label, token) values
  ('00000000-0000-0000-0000-0000000007d1', '9', 'test-table-nine-77');

-- What the app's server writes when a customer picks "Pay now" (price 20 at the time).
insert into public.table_orders (id, table_id, table_label, lines, total, phone, status, pay_method, payment_ref) values
  ('00000000-0000-0000-0000-0000000007e1', '00000000-0000-0000-0000-0000000007d1', '9',
   '[{"menu_item_id": "00000000-0000-0000-0000-0000000007c1", "qty": 2, "options": [], "unit_price": 20}]', 40,
   '971500000707', 'unpaid', 'online', 'zi_test_paid_1'),
  ('00000000-0000-0000-0000-0000000007e2', '00000000-0000-0000-0000-0000000007d1', '9',
   '[{"menu_item_id": "00000000-0000-0000-0000-0000000007c2", "qty": 1, "options": [], "unit_price": 15}]', 15,
   null, 'unpaid', 'online', 'zi_test_paid_2');
-- The price changed after the customer paid: the sale keeps what they paid.
update public.menu_items set selling_price = 22 where id = '00000000-0000-0000-0000-0000000007c1';

select ok(not has_function_privilege('authenticated', 'public.table_order_paid(uuid, text, numeric)', 'execute'), 'staff cannot mark a table order paid');
select ok(not has_function_privilege('anon', 'public.table_order_paid(uuid, text, numeric)', 'execute'), 'signed-out visitors cannot mark a table order paid');
select throws_ok($$ select public.table_order_paid('00000000-0000-0000-0000-0000000007e1', 'zi_someone_else', 40) $$,
  'P0001', 'wrong_payment', 'another payment cannot pay for this order');

create temp table paid (n int, r jsonb);
insert into paid select 1, public.table_order_paid('00000000-0000-0000-0000-0000000007e1', 'zi_test_paid_1', 40);
insert into paid select 2, public.table_order_paid('00000000-0000-0000-0000-0000000007e1', 'zi_test_paid_1', 40);

select is((select count(*)::int from public.orders where client_ref = '00000000-0000-0000-0000-0000000007e1'), 1, 'paid order placed once');
select is((select (r ->> 'duplicate')::boolean from paid where n = 2), true, 'confirming again changes nothing');
select is((select table_no from public.orders where client_ref = '00000000-0000-0000-0000-0000000007e1'), '9', 'it carries the table number');
select is((select total from public.orders where client_ref = '00000000-0000-0000-0000-0000000007e1'), 40::numeric, 'at the price the customer paid');
select is((select string_agg(method || ' ' || amount, ',') from public.payments
            where order_id = (select id from public.orders where client_ref = '00000000-0000-0000-0000-0000000007e1')),
          'app 40.00', 'recorded as paid online (app), not cash or card');
select is((select status from public.table_orders where id = '00000000-0000-0000-0000-0000000007e1'), 'accepted', 'table order accepted');
select ok((select paid_at is not null and paid_amount = 40 and problem is null from public.table_orders where id = '00000000-0000-0000-0000-0000000007e1'), 'payment kept on the table order');
select is((select stamps from public.customers where phone = '971500000707'), 2, 'the customer got 2 stamps');
select ok((select external_ref like 'Ziina %' from public.orders where client_ref = '00000000-0000-0000-0000-0000000007e1'), 'the Ziina payment is noted on the sale');

-- Paid, but the order can't be placed (here: no channel to sell on): it waits at the POS for staff.
update public.channels set active = false;
insert into paid select 3, public.table_order_paid('00000000-0000-0000-0000-0000000007e2', 'zi_test_paid_2', 15);
select ok((select r ? 'problem' from paid where n = 3), 'a problem is reported, not lost');
select is((select status from public.table_orders where id = '00000000-0000-0000-0000-0000000007e2'), 'pending', 'it shows at the POS');
select ok((select paid_at is not null and problem is not null from public.table_orders where id = '00000000-0000-0000-0000-0000000007e2'), 'marked paid, with the reason');
select ok(exists (select 1 from public.notifications where title = 'table_order_paid_problem'), 'the owner is told');
select is((select count(*)::int from public.orders where client_ref = '00000000-0000-0000-0000-0000000007e2'), 0, 'no half-made sale');

select * from finish();
rollback;
