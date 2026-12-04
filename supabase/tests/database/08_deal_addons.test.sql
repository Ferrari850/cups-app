-- Deal add-ons: a breakfast item on Talabat with "Spanish Latte for AED 10". The latte becomes its
-- own order line at the deal price, with its own recipe's cost and stock, on the bar screen.
-- The deal is offered only on Talabat. Other add-ons work as before.
-- Runs on a throwaway local database (`npm run test:db`). Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

-------------------------------------------------------------------------------
-- Fixtures
-------------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000008a1', 'owner8@test.local', '{"full_name":"Owner"}');

-- Turkey 0.05 AED/g, croissant 2 AED, beans 0.10 AED/g, milk 0.005 AED/ml, cup 1 AED.
insert into public.items (id, name, base_unit, unit_cost) values
  ('00000000-0000-0000-0000-0000000008b1', 'Test turkey8', 'g', 0.05),
  ('00000000-0000-0000-0000-0000000008b2', 'Test croissant8', 'pcs', 2),
  ('00000000-0000-0000-0000-0000000008b3', 'Test beans8', 'g', 0.10),
  ('00000000-0000-0000-0000-0000000008b4', 'Test milk8', 'ml', 0.005),
  ('00000000-0000-0000-0000-0000000008b5', 'Test cup8', 'pcs', 1);

insert into public.menu_items (id, name, category, selling_price, station) values
  ('00000000-0000-0000-0000-0000000008c1', 'Test Turkey Croissant8', 'Breakfast8', 19, 'kitchen'),
  ('00000000-0000-0000-0000-0000000008c2', 'Test Spanish Latte8', 'Coffee8', 19, 'bar');
-- Talabat: the croissant is AED 23.
insert into public.channel_prices (menu_item_id, channel_id, price)
  select '00000000-0000-0000-0000-0000000008c1', id, 23 from public.channels where code = 'talabat';

-- Croissant: 60 g turkey + 1 croissant = 5.00. Latte: 18 g beans + 200 ml milk + cup = 1.80 + 1.00 + 1.00 = 3.80.
insert into public.recipe_lines (menu_item_id, item_id, quantity, packaging) values
  ('00000000-0000-0000-0000-0000000008c1', '00000000-0000-0000-0000-0000000008b1', 60, false),
  ('00000000-0000-0000-0000-0000000008c1', '00000000-0000-0000-0000-0000000008b2', 1, false),
  ('00000000-0000-0000-0000-0000000008c2', '00000000-0000-0000-0000-0000000008b3', 18, false),
  ('00000000-0000-0000-0000-0000000008c2', '00000000-0000-0000-0000-0000000008b4', 200, false),
  ('00000000-0000-0000-0000-0000000008c2', '00000000-0000-0000-0000-0000000008b5', 1, true);

-- Group "Coffee deal": Spanish Latte, sold as the menu item, AED 10 on Talabat only.
-- Group "Extras": Extra turkey +2 (through the channel rule), Talabat price 4.
insert into public.modifier_groups (id, name, max_select) values
  ('00000000-0000-0000-0000-0000000008d1', 'Test coffee deal8', 1),
  ('00000000-0000-0000-0000-0000000008d2', 'Test extras8', 1);
insert into public.modifier_options (id, group_id, name, price_delta, menu_item_id, channel_only, no_stock, item_id, quantity) values
  ('00000000-0000-0000-0000-0000000008e1', '00000000-0000-0000-0000-0000000008d1', 'Spanish Latte deal', 0,
   '00000000-0000-0000-0000-0000000008c2', true, true, null, null),
  ('00000000-0000-0000-0000-0000000008e2', '00000000-0000-0000-0000-0000000008d2', 'Extra turkey', 2,
   null, false, false, '00000000-0000-0000-0000-0000000008b1', 20);
insert into public.modifier_option_prices (option_id, channel_id, price)
  select '00000000-0000-0000-0000-0000000008e1'::uuid, id, 10 from public.channels where code = 'talabat'
  union all
  select '00000000-0000-0000-0000-0000000008e2'::uuid, id, 4 from public.channels where code = 'talabat';
insert into public.menu_item_modifier_groups values
  ('00000000-0000-0000-0000-0000000008c1', '00000000-0000-0000-0000-0000000008d1'),
  ('00000000-0000-0000-0000-0000000008c1', '00000000-0000-0000-0000-0000000008d2');

create function pg_temp.sell(channel text, opts jsonb, qty integer, amount numeric) returns uuid language plpgsql as $$
declare r jsonb;
begin
  r := public.place_order(jsonb_build_object(
    'channel_id', (select id from public.channels where code = channel),
    'lines', jsonb_build_array(jsonb_build_object('menu_item_id', '00000000-0000-0000-0000-0000000008c1', 'qty', qty, 'options', opts)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'app', 'amount', amount))));
  return (r ->> 'id')::uuid;
end $$;
create function pg_temp.used(oid uuid, item text) returns numeric language sql as $$
  select coalesce(-sum(qty), 0) from public.stock_movements where order_id = oid and item_id = item::uuid
$$;
create temp table sold (label text primary key, id uuid);
grant all on sold to authenticated;

update public.channels set active = true where code = 'talabat';
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000008a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 2 croissants with the coffee deal on Talabat: 2 x (23 + 10) = 66.
insert into sold values ('deal', pg_temp.sell('talabat', '["00000000-0000-0000-0000-0000000008e1"]', 2, 66));
-- 1 croissant with the deal and extra turkey (Talabat price 4): 23 + 4 + 10 = 37.
insert into sold values ('deal_extra', pg_temp.sell('talabat', '["00000000-0000-0000-0000-0000000008e1", "00000000-0000-0000-0000-0000000008e2"]', 1, 37));
-- Walk-in with extra turkey: 19 + 2 = 21 (no own walk-in price: the rule, x 1).
insert into sold values ('walkin_extra', pg_temp.sell('walk_in', '["00000000-0000-0000-0000-0000000008e2"]', 1, 21));

select throws_like($$ select pg_temp.sell('walk_in', '["00000000-0000-0000-0000-0000000008e1"]', 1, 19) $$,
                   'option_not_on_channel%', 'the Talabat deal is refused on walk-in');
select throws_like($$ select pg_temp.sell('talabat', '["00000000-0000-0000-0000-0000000008e1"]', 1, 23) $$,
                   'payment_mismatch%', 'the deal drink is charged');
reset role;

create function pg_temp.oid(label text) returns uuid language sql as $$ select id from sold s where s.label = $1 $$;
create function pg_temp.line(label text, item text) returns public.order_lines language sql as $$
  select * from public.order_lines where order_id = pg_temp.oid(label) and menu_item_id = item::uuid
$$;

-------------------------------------------------------------------------------
-- Lines, prices and stations
-------------------------------------------------------------------------------
select is((select count(*)::int from public.order_lines where order_id = pg_temp.oid('deal')), 2, 'deal: croissant line + latte line');
select is((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c1')).unit_price, 23.00::numeric, 'croissant keeps its Talabat price');
select is((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c1')).modifiers, '[]'::jsonb, 'the deal is not listed as an add-on on the croissant');
select is((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c2')).unit_price, 10.00::numeric, 'latte at the deal price');
select is((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c2')).qty, 2, 'one latte per croissant');
select is((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c2')).station, 'bar', 'latte goes to the bar screen');
select is((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c1')).station, 'kitchen', 'croissant goes to the kitchen screen');
select ok((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c2')).note like 'Deal with Test Turkey Croissant8%', 'latte line says which item it came with');
select is((select total from public.orders where id = pg_temp.oid('deal')), 66.00::numeric, 'order total 2 x (23 + 10)');
select is((pg_temp.line('deal_extra', '00000000-0000-0000-0000-0000000008c1')).unit_price, 27.00::numeric, 'extra turkey at its own Talabat price 4 (not 2 x 1.37)');
select is((pg_temp.line('walkin_extra', '00000000-0000-0000-0000-0000000008c1')).unit_price, 21.00::numeric, 'walk-in extra turkey through the rule');

-------------------------------------------------------------------------------
-- Cost and stock
-------------------------------------------------------------------------------
select is((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c2')).unit_cost, 3.8000::numeric, 'latte costed with its own recipe');
select is((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c2')).packaging_cost, 1.0000::numeric, 'latte packaging kept apart');
select is((pg_temp.line('deal', '00000000-0000-0000-0000-0000000008c1')).unit_cost, 5.0000::numeric, 'croissant cost unchanged');
select is((select cost from public.orders where id = pg_temp.oid('deal')), 17.60::numeric, 'order cost 2 x (5.00 + 3.80)');
select is(pg_temp.used(pg_temp.oid('deal'), '00000000-0000-0000-0000-0000000008b3'), 36::numeric, '2 lattes: 36 g beans out');
select is(pg_temp.used(pg_temp.oid('deal'), '00000000-0000-0000-0000-0000000008b4'), 400::numeric, '2 lattes: 400 ml milk out');
select is(pg_temp.used(pg_temp.oid('deal'), '00000000-0000-0000-0000-0000000008b5'), 2::numeric, '2 lattes: 2 cups out');
select is(pg_temp.used(pg_temp.oid('deal'), '00000000-0000-0000-0000-0000000008b2'), 2::numeric, '2 croissants out');

-------------------------------------------------------------------------------
-- Offline: the POS price includes the deal; the croissant line is not charged twice.
-------------------------------------------------------------------------------
set local role authenticated;
insert into sold select 'offline', (public.place_order(jsonb_build_object(
  'channel_id', (select id from public.channels where code = 'talabat'),
  'offline', true, 'client_ref', gen_random_uuid(), 'taken_at', now(),
  'lines', jsonb_build_array(jsonb_build_object('menu_item_id', '00000000-0000-0000-0000-0000000008c1', 'qty', 1,
           'options', '["00000000-0000-0000-0000-0000000008e1"]'::jsonb, 'unit_price', 33)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'app', 'amount', 33)))) ->> 'id')::uuid;
reset role;
select is((select total from public.orders where id = pg_temp.oid('offline')), 33.00::numeric, 'offline deal order total 33, not 43');

select * from finish();
rollback;
