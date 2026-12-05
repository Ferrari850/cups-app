-- Owner-only order delete (for test orders): managers and staff are refused; the owner's delete
-- removes the order, its lines, payments and stock movements, takes back stamps and the visit,
-- removes a customer who joined with it, and keeps a copy in order_deletions.
-- Runs on a throwaway local database (`npm run test:db`). Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

-------------------------------------------------------------------------------
-- Fixtures
-------------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000b11', 'owner11@test.local',   '{"full_name":"Owner"}'),
  ('00000000-0000-0000-0000-000000000b12', 'manager11@test.local', '{"full_name":"Manager"}'),
  ('00000000-0000-0000-0000-000000000b13', 'cashier11@test.local', '{"full_name":"Cashier"}');
update public.profiles set role = 'owner'   where id = '00000000-0000-0000-0000-000000000b11';
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-000000000b12';
update public.profiles set role = 'staff'   where id = '00000000-0000-0000-0000-000000000b13';

insert into public.items (id, name, base_unit, unit_cost) values
  ('00000000-0000-0000-0000-000000000b21', 'Test beans11', 'g', 0.10);
insert into public.menu_items (id, name, category, selling_price) values
  ('00000000-0000-0000-0000-000000000b31', 'Test Latte11', 'Coffee11', 21);
insert into public.recipe_lines (menu_item_id, item_id, quantity, packaging) values
  ('00000000-0000-0000-0000-000000000b31', '00000000-0000-0000-0000-000000000b21', 18, false);
update public.cafe_settings set stamp_categories = array['Coffee11'];

create function pg_temp.act_as(who uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
end $$;
create temp table sold (label text primary key, id uuid);
grant all on sold to authenticated;
create function pg_temp.sell(label text, phone text) returns uuid language plpgsql as $$
declare r jsonb;
begin
  r := public.place_order(jsonb_build_object(
    'channel_id', (select id from public.channels where code = 'walk_in'),
    'loyalty_phone', phone,
    'lines', jsonb_build_array(jsonb_build_object('menu_item_id', '00000000-0000-0000-0000-000000000b31', 'qty', 2, 'options', '[]'::jsonb)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 42))));
  insert into sold values (label, (r ->> 'id')::uuid);
  return (r ->> 'id')::uuid;
end $$;

-------------------------------------------------------------------------------
-- Sales (as the cashier): a new customer's first order, and an order with no customer
-------------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-000000000b13');
set local role authenticated;
select pg_temp.sell('with_customer', '0509876543');
select pg_temp.sell('plain', null);

reset role;
select is((select stamps from public.customers where phone = '971509876543'), 2, 'the customer earned 2 stamps');
select is((select -sum(qty) from public.stock_movements where item_id = '00000000-0000-0000-0000-000000000b21'), 72::numeric, '4 lattes used 72 g of beans');

-------------------------------------------------------------------------------
-- Only the owner
-------------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-000000000b13');
set local role authenticated;
select throws_ok($$ select public.delete_order((select id from sold where label = 'plain')) $$, 'P0001', 'owner_only', 'staff cannot delete an order');
select pg_temp.act_as('00000000-0000-0000-0000-000000000b12');
select throws_ok($$ select public.delete_order((select id from sold where label = 'plain')) $$, 'P0001', 'owner_only', 'a manager cannot delete an order');
reset role;
select is((select count(*)::int from public.orders where id in (select id from sold)), 2, 'both orders are still there');

-------------------------------------------------------------------------------
-- The owner deletes both
-------------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-000000000b11');
set local role authenticated;
select lives_ok($$ select public.delete_order((select id from sold where label = 'plain')) $$, 'the owner deletes an order');
select lives_ok($$ select public.delete_order((select id from sold where label = 'with_customer')) $$, 'the owner deletes the customer''s order');
select throws_ok($$ select public.delete_order((select id from sold where label = 'plain')) $$, 'P0001', 'order_not_found', 'a deleted order cannot be deleted twice');
select is((select count(*)::int from public.order_deletions where order_id in (select id from sold)), 2, 'the owner sees both deletions in the log');
reset role;

select is((select count(*)::int from public.orders where id in (select id from sold)), 0, 'the orders are gone');
select is((select count(*)::int from public.order_lines where order_id in (select id from sold)), 0, 'their lines are gone');
select is((select count(*)::int from public.payments where order_id in (select id from sold)), 0, 'their payments are gone');
select is((select count(*)::int from public.stock_movements where order_id in (select id from sold)), 0, 'their stock movements are gone');
select is((select coalesce(sum(qty), 0) from public.stock_movements where item_id = '00000000-0000-0000-0000-000000000b21'), 0::numeric, 'the beans are back in stock');
select is((select count(*)::int from public.customers where phone = '971509876543'), 0, 'the customer who joined with that order is removed');
select is((select snapshot -> 'order' ->> 'total' from public.order_deletions where order_id = (select id from sold where label = 'plain'))::numeric, 42::numeric, 'the log keeps a copy of the order');

-- Managers do not see the log.
select pg_temp.act_as('00000000-0000-0000-0000-000000000b12');
set local role authenticated;
select is((select count(*)::int from public.order_deletions), 0, 'managers cannot read the deletion log');
reset role;

select * from finish();
rollback;
