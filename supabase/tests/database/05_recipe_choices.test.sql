-- Recipe choices: the customer's pick (Ethiopia beans, oat milk) replaces the recipe's ingredient,
-- in the recipe's amount, for both the cost saved with the sale and the stock taken out.
-- Runs on a throwaway local database (`npm run test:db`). Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

-------------------------------------------------------------------------------
-- Fixtures
-------------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000005a1', 'owner5@test.local', '{"full_name":"Owner"}');

-- Brazil 0.10 AED/g, Ethiopia 0.20 AED/g, milk 0.005 AED/ml, oat 0.012 AED/ml, cup 1 AED.
insert into public.items (id, name, base_unit, unit_cost) values
  ('00000000-0000-0000-0000-0000000005b1', 'Brazil beans', 'g', 0.10),
  ('00000000-0000-0000-0000-0000000005b2', 'Ethiopia beans', 'g', 0.20),
  ('00000000-0000-0000-0000-0000000005b3', 'Fresh milk', 'ml', 0.005),
  ('00000000-0000-0000-0000-0000000005b4', 'Oat milk', 'ml', 0.012),
  ('00000000-0000-0000-0000-0000000005b5', 'Cup 12oz', 'pcs', 1);

-- Americano 15 AED: 20 g beans + a cup. Flat white 18 AED: 18 g beans + 150 ml milk.
insert into public.menu_items (id, name, category, selling_price) values
  ('00000000-0000-0000-0000-0000000005c1', 'Test Americano', 'Coffee', 15),
  ('00000000-0000-0000-0000-0000000005c2', 'Test Flat white', 'Coffee', 18);

-- Groups: Beans (Brazil = no ingredient, Ethiopia = Ethiopia beans), Milk (Normal, Oat +3),
-- Extras (extra shot: 10 g Brazil on top, not a recipe choice).
insert into public.modifier_groups (id, name, max_select) values
  ('00000000-0000-0000-0000-0000000005d1', 'Test Beans', 1),
  ('00000000-0000-0000-0000-0000000005d2', 'Test Milk', 1),
  ('00000000-0000-0000-0000-0000000005d3', 'Test Extras', 2);
insert into public.modifier_options (id, group_id, name, price_delta, item_id, quantity) values
  ('00000000-0000-0000-0000-0000000005e1', '00000000-0000-0000-0000-0000000005d1', 'Brazil', 0, null, null),
  ('00000000-0000-0000-0000-0000000005e2', '00000000-0000-0000-0000-0000000005d1', 'Ethiopia', 0, '00000000-0000-0000-0000-0000000005b2', 99),
  ('00000000-0000-0000-0000-0000000005e3', '00000000-0000-0000-0000-0000000005d2', 'Normal', 0, null, null),
  ('00000000-0000-0000-0000-0000000005e4', '00000000-0000-0000-0000-0000000005d2', 'Oat', 3, '00000000-0000-0000-0000-0000000005b4', null),
  ('00000000-0000-0000-0000-0000000005e5', '00000000-0000-0000-0000-0000000005d3', 'Extra shot', 2, '00000000-0000-0000-0000-0000000005b1', 10);
insert into public.menu_item_modifier_groups values
  ('00000000-0000-0000-0000-0000000005c1', '00000000-0000-0000-0000-0000000005d1'),
  ('00000000-0000-0000-0000-0000000005c1', '00000000-0000-0000-0000-0000000005d3'),
  ('00000000-0000-0000-0000-0000000005c2', '00000000-0000-0000-0000-0000000005d1'),
  ('00000000-0000-0000-0000-0000000005c2', '00000000-0000-0000-0000-0000000005d2');

insert into public.recipe_lines (menu_item_id, item_id, quantity, packaging, choice_group_id) values
  ('00000000-0000-0000-0000-0000000005c1', '00000000-0000-0000-0000-0000000005b1', 20, false, '00000000-0000-0000-0000-0000000005d1'),
  ('00000000-0000-0000-0000-0000000005c1', '00000000-0000-0000-0000-0000000005b5', 1, true, null),
  ('00000000-0000-0000-0000-0000000005c2', '00000000-0000-0000-0000-0000000005b1', 18, false, '00000000-0000-0000-0000-0000000005d1'),
  ('00000000-0000-0000-0000-0000000005c2', '00000000-0000-0000-0000-0000000005b3', 150, false, '00000000-0000-0000-0000-0000000005d2');

create function pg_temp.sell(item text, opts jsonb, amount numeric) returns uuid language plpgsql as $$
declare r jsonb;
begin
  r := public.place_order(jsonb_build_object(
    'channel_id', (select id from public.channels where code = 'walk_in'),
    'lines', jsonb_build_array(jsonb_build_object('menu_item_id', item, 'qty', 2, 'options', opts)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', amount))));
  return (r ->> 'id')::uuid;
end $$;
create function pg_temp.used(oid uuid, item text) returns numeric language sql as $$
  select coalesce(-sum(qty), 0) from public.stock_movements where order_id = oid and item_id = item::uuid
$$;
create temp table sold (label text primary key, id uuid);
grant all on sold to authenticated;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000005a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 2 Americanos each way, and 2 flat whites.
insert into sold values ('plain', pg_temp.sell('00000000-0000-0000-0000-0000000005c1', '[]', 30));
insert into sold values ('brazil', pg_temp.sell('00000000-0000-0000-0000-0000000005c1', '["00000000-0000-0000-0000-0000000005e1"]', 30));
insert into sold values ('ethiopia', pg_temp.sell('00000000-0000-0000-0000-0000000005c1', '["00000000-0000-0000-0000-0000000005e2"]', 30));
insert into sold values ('eth_shot', pg_temp.sell('00000000-0000-0000-0000-0000000005c1', '["00000000-0000-0000-0000-0000000005e2", "00000000-0000-0000-0000-0000000005e5"]', 34));
insert into sold values ('fw_eth_oat', pg_temp.sell('00000000-0000-0000-0000-0000000005c2', '["00000000-0000-0000-0000-0000000005e2", "00000000-0000-0000-0000-0000000005e4"]', 42));
reset role;

create function pg_temp.oid(label text) returns uuid language sql as $$ select id from sold s where s.label = $1 $$;
create function pg_temp.cost(label text) returns numeric language sql as $$
  select unit_cost from public.order_lines where order_id = pg_temp.oid(label)
$$;

-------------------------------------------------------------------------------
-- Cost per cup
-------------------------------------------------------------------------------
select is(pg_temp.cost('plain'), 3.0000::numeric, 'nothing picked: 20 g Brazil 2.00 + cup 1.00');
select is(pg_temp.cost('brazil'), 3.0000::numeric, 'Brazil (no ingredient linked) = the recipe');
select is(pg_temp.cost('ethiopia'), 5.0000::numeric, 'Ethiopia: 20 g Ethiopia 4.00 + cup 1.00 (not both beans, not the option''s 99 g)');
select is(pg_temp.cost('eth_shot'), 6.0000::numeric, 'Ethiopia + extra shot: the extra (10 g Brazil = 1.00) is still added on top');
select is(pg_temp.cost('fw_eth_oat'), 5.4000::numeric, 'flat white Ethiopia + oat: 18 g x 0.20 + 150 ml x 0.012 = 3.60 + 1.80');
select is((select packaging_cost from public.order_lines where order_id = pg_temp.oid('ethiopia')), 1.0000::numeric, 'packaging cost kept apart');
select is((select cost from public.orders where id = pg_temp.oid('ethiopia')), 10.00::numeric, 'order cost = 2 cups x 5.00');

-------------------------------------------------------------------------------
-- Stock taken out (2 cups each)
-------------------------------------------------------------------------------
select is(pg_temp.used(pg_temp.oid('plain'), '00000000-0000-0000-0000-0000000005b1'), 40::numeric, 'plain: 40 g Brazil out');
select is(pg_temp.used(pg_temp.oid('ethiopia'), '00000000-0000-0000-0000-0000000005b2'), 40::numeric, 'Ethiopia: 40 g Ethiopia out');
select is(pg_temp.used(pg_temp.oid('ethiopia'), '00000000-0000-0000-0000-0000000005b1'), 0::numeric, 'Ethiopia: no Brazil out');
select is(pg_temp.used(pg_temp.oid('ethiopia'), '00000000-0000-0000-0000-0000000005b5'), 2::numeric, 'Ethiopia: 2 cups out');
select is(pg_temp.used(pg_temp.oid('eth_shot'), '00000000-0000-0000-0000-0000000005b1'), 20::numeric, 'extra shot: 2 x 10 g Brazil on top');
select is(pg_temp.used(pg_temp.oid('eth_shot'), '00000000-0000-0000-0000-0000000005b2'), 40::numeric, 'extra shot: Ethiopia still 40 g');
select is(pg_temp.used(pg_temp.oid('fw_eth_oat'), '00000000-0000-0000-0000-0000000005b4'), 300::numeric, 'oat: 2 x 150 ml oat out');
select is(pg_temp.used(pg_temp.oid('fw_eth_oat'), '00000000-0000-0000-0000-0000000005b3'), 0::numeric, 'oat: no fresh milk out');

select is((select sum(qty) from public.stock_movements where order_id = pg_temp.oid('ethiopia') and kind = 'sale'), -42::numeric,
          'Ethiopia sale took 40 g + 2 cups');

select is((select count(*)::int from public.recipe_usage('00000000-0000-0000-0000-0000000005c1', '{}')), 2, 'recipe_usage lists every recipe line');

select * from finish();
rollback;
