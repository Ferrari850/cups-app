-- App rewards: Beanz gives its own customers a free drink after 6 and pays the cafe nothing for it.
-- The POS marks the drink "Beanz reward": AED 0, still costed, taken from stock and sent to the bar,
-- and counted in the report's free drinks. Only on channels that offer it, only drinks.
-- Runs on a throwaway local database (`npm run test:db`). Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

-------------------------------------------------------------------------------
-- Fixtures
-------------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000aa1', 'owner10@test.local', '{"full_name":"Owner"}');

-- Latte: 18 g beans (0.10/g) + 200 ml milk (0.005/ml) + cup (1, packaging) = 3.80. Oat +3, 200 ml at 0.012.
insert into public.items (id, name, base_unit, unit_cost) values
  ('00000000-0000-0000-0000-000000000ab1', 'Test beans10', 'g', 0.10),
  ('00000000-0000-0000-0000-000000000ab2', 'Test milk10', 'ml', 0.005),
  ('00000000-0000-0000-0000-000000000ab3', 'Test cup10', 'pcs', 1),
  ('00000000-0000-0000-0000-000000000ab4', 'Test oat10', 'ml', 0.012);
insert into public.menu_items (id, name, category, selling_price, station) values
  ('00000000-0000-0000-0000-000000000ac1', 'Test Latte10', 'Coffee10', 21, 'bar'),
  ('00000000-0000-0000-0000-000000000ac2', 'Test Cake10', 'Dessert10', 18, 'kitchen');
insert into public.recipe_lines (menu_item_id, item_id, quantity, packaging) values
  ('00000000-0000-0000-0000-000000000ac1', '00000000-0000-0000-0000-000000000ab1', 18, false),
  ('00000000-0000-0000-0000-000000000ac1', '00000000-0000-0000-0000-000000000ab2', 200, false),
  ('00000000-0000-0000-0000-000000000ac1', '00000000-0000-0000-0000-000000000ab3', 1, true);
insert into public.modifier_groups (id, name, max_select) values ('00000000-0000-0000-0000-000000000ad1', 'Test milk10', 1);
insert into public.modifier_options (id, group_id, name, price_delta, item_id, quantity) values
  ('00000000-0000-0000-0000-000000000ae1', '00000000-0000-0000-0000-000000000ad1', 'Oat10', 3, '00000000-0000-0000-0000-000000000ab4', 200);
insert into public.menu_item_modifier_groups values ('00000000-0000-0000-0000-000000000ac1', '00000000-0000-0000-0000-000000000ad1');
update public.cafe_settings set stamp_categories = array['Coffee10'];
update public.channels set active = true where code in ('beanz', 'talabat');

select ok((select app_rewards from public.channels where code = 'beanz'), 'Beanz offers app rewards');
select ok(not (select app_rewards from public.channels where code = 'talabat'), 'Talabat does not');

-- lines: [[item, qty, app_reward, [options]]]
create function pg_temp.sell(channel text, lines jsonb, amount numeric) returns uuid language plpgsql as $$
declare r jsonb;
begin
  r := public.place_order(jsonb_build_object(
    'channel_id', (select id from public.channels where code = channel),
    'lines', (select jsonb_agg(jsonb_build_object('menu_item_id', l ->> 0, 'qty', (l ->> 1)::int,
                                                  'app_reward', (l ->> 2)::boolean, 'options', coalesce(l -> 3, '[]')))
              from jsonb_array_elements(lines) l),
    'payments', case when amount > 0 then jsonb_build_array(jsonb_build_object('method', 'app', 'amount', amount)) else '[]'::jsonb end));
  return (r ->> 'id')::uuid;
end $$;
create function pg_temp.used(oid uuid, item text) returns numeric language sql as $$
  select coalesce(-sum(qty), 0) from public.stock_movements where order_id = oid and item_id = item::uuid
$$;
create temp table sold (label text primary key, id uuid);
grant all on sold to authenticated;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000aa1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- Only the free latte: nothing to pay.
insert into sold values ('free', pg_temp.sell('beanz', '[["00000000-0000-0000-0000-000000000ac1", 1, true]]', 0));
-- A paid latte + a free latte with oat milk (add-on still charged): 21 + 3 = 24.
insert into sold values ('mixed', pg_temp.sell('beanz',
  '[["00000000-0000-0000-0000-000000000ac1", 1, false], ["00000000-0000-0000-0000-000000000ac1", 1, true, ["00000000-0000-0000-0000-000000000ae1"]]]', 24));

select throws_like($$ select pg_temp.sell('talabat', '[["00000000-0000-0000-0000-000000000ac1", 1, true]]', 0) $$,
                   'app_free_channel%', 'refused on an app without rewards');
select throws_like($$ select pg_temp.sell('beanz', '[["00000000-0000-0000-0000-000000000ac2", 1, true]]', 0) $$,
                   'app_free_not_drink%', 'refused on food');
select throws_like($$ select pg_temp.sell('beanz', '[["00000000-0000-0000-0000-000000000ac1", 2, true]]', 0) $$,
                   'bad_quantity%', 'one free drink per line');
reset role;

create function pg_temp.oid(label text) returns uuid language sql as $$ select id from sold s where s.label = $1 $$;
create function pg_temp.free_line(label text) returns public.order_lines language sql as $$
  select * from public.order_lines where order_id = pg_temp.oid(label) and free_kind = 'app'
$$;

-------------------------------------------------------------------------------
-- Money: AED 0, no VAT or commission on it
-------------------------------------------------------------------------------
select is((select total from public.orders where id = pg_temp.oid('free')), 0.00::numeric, 'free order total 0');
select is((select vat from public.orders where id = pg_temp.oid('free')), 0.00::numeric, 'no VAT on it');
select is((select commission from public.orders where id = pg_temp.oid('free')), 0.00::numeric, 'no Beanz commission on it');
select is((select count(*)::int from public.payments where order_id = pg_temp.oid('free')), 0, 'no payment recorded');
select is((pg_temp.free_line('free')).unit_price, 0.00::numeric, 'drink at AED 0');
select ok((pg_temp.free_line('free')).note like 'Beanz reward%', 'line says Beanz reward');
select is((pg_temp.free_line('free')).station, 'bar', 'still goes to the bar screen');
select is((select total from public.orders where id = pg_temp.oid('mixed')), 24.00::numeric, 'mixed: paid latte 21 + oat 3 on the free one');
select is((pg_temp.free_line('mixed')).unit_price, 3.00::numeric, 'free latte: only the add-on is charged');

-------------------------------------------------------------------------------
-- Cost and stock: still made
-------------------------------------------------------------------------------
select is((pg_temp.free_line('free')).unit_cost, 3.8000::numeric, 'free latte costed with its recipe');
select is((select cost from public.orders where id = pg_temp.oid('free')), 3.80::numeric, 'order cost 3.80');
select is(pg_temp.used(pg_temp.oid('free'), '00000000-0000-0000-0000-000000000ab1'), 18::numeric, '18 g beans out');
select is(pg_temp.used(pg_temp.oid('free'), '00000000-0000-0000-0000-000000000ab3'), 1::numeric, '1 cup out');

-------------------------------------------------------------------------------
-- Report: free drinks given
-------------------------------------------------------------------------------
-- As the owner (the signed-in user above), outside the authenticated role so the temp table can be made.
create temp table rep as select public.sales_report((now() at time zone 'Asia/Dubai')::date, (now() at time zone 'Asia/Dubai')::date) as r;
select is((select (x ->> 'qty')::int from rep, jsonb_array_elements(r -> 'free_drinks') x where x ->> 'kind' = 'app' and x ->> 'code' = 'beanz'),
          2, 'report: 2 Beanz reward drinks');
select is((select (x ->> 'cost')::numeric from rep, jsonb_array_elements(r -> 'free_drinks') x where x ->> 'kind' = 'app' and x ->> 'code' = 'beanz'),
          10.0000::numeric, 'report: their cost 3.80 + (3.80 + 2.40 oat)');

select * from finish();
rollback;
