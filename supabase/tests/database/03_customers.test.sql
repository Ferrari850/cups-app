-- Stamp card checks: joining by phone, stamps per coffee, double stamps, bonus stamps, free drinks,
-- the birthday gift, refunds and "Delete my data". Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

-------------------------------------------------------------------------------
-- Fixtures
-------------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@test.local',   '{"full_name":"Owner"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'cashier@test.local', '{"full_name":"Cashier"}');

-- Latte 21 (a coffee: "White"), Croissant 12.50 (not a coffee), oat milk +3.
insert into public.menu_items (id, name, category, selling_price) values
  ('00000000-0000-0000-0000-0000000000c1', 'Latte', 'White', 21),
  ('00000000-0000-0000-0000-0000000000c2', 'Croissant', 'Breakfast', 12.5);
insert into public.modifier_groups (id, name, max_select) values ('00000000-0000-0000-0000-0000000000d1', 'Milk', 1);
insert into public.modifier_options (id, group_id, name, price_delta) values
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1', 'Oat', 3);
insert into public.menu_item_modifier_groups values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1');
update public.cafe_settings set stamps_per_reward = 3, stamp_categories = array['White'], double_stamps_on = null;

create function pg_temp.act_as(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', case who when 'owner' then '00000000-0000-0000-0000-0000000000a1' else '00000000-0000-0000-0000-0000000000a3' end,
    'role', 'authenticated')::text, true);
end $$;
-- Order JSON: lines as [[item, qty, [options], reward]], payments as [[method, amount]].
create function pg_temp.order_json(phone text, lines jsonb, payments jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'channel_id', (select id from public.channels where code = 'walk_in'),
    'loyalty_phone', phone,
    'lines', (select jsonb_agg(jsonb_build_object('menu_item_id', l ->> 0, 'qty', (l ->> 1)::int,
                'options', coalesce(l -> 2, '[]'), 'reward', coalesce((l ->> 3)::boolean, false))) from jsonb_array_elements(lines) l),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('method', p ->> 0, 'amount', (p ->> 1)::numeric)), '[]') from jsonb_array_elements(payments) p))
$$;
create function pg_temp.stamps(phone text) returns integer language sql as $$
  select (public.pos_find_customer($1) ->> 'stamps')::int $$;
create temp table placed (label text primary key, id uuid, res jsonb);
grant all on placed to authenticated;
create function pg_temp.sell(label text, phone text, lines jsonb, payments jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := public.place_order(pg_temp.order_json(phone, lines, payments));
  insert into placed values (label, (r ->> 'id')::uuid, r);
  return r;
end $$;

-------------------------------------------------------------------------------
-- 1. Phone numbers: every way of writing the same UAE mobile is one customer
-------------------------------------------------------------------------------
select is(public.normalize_phone(x), '971501234567', format('%s -> 971501234567', x))
from (values ('050 123 4567'), ('+971 50 123 4567'), ('00971501234567'), ('501234567'), ('٠٥٠١٢٣٤٥٦٧')) t(x);
select is(public.normalize_phone('12'), null, 'too short is not a phone');

-------------------------------------------------------------------------------
-- 2. Joining and earning stamps (as the cashier)
-------------------------------------------------------------------------------
select pg_temp.act_as('cashier');
set local role authenticated;

select is((public.pos_find_customer('0501234567') ->> 'found')::boolean, false, 'a new number is not on the card yet');
select throws_ok($$ select public.pos_find_customer('12') $$, 'P0001', 'bad_phone', 'a bad number is refused');

-- 2 lattes + 1 croissant: 2 stamps (croissants do not count). The customer joins with this order.
select is((pg_temp.sell('first', '050 123 4567', '[["00000000-0000-0000-0000-0000000000c1", 2], ["00000000-0000-0000-0000-0000000000c2", 1]]', '[["cash", 54.5]]')
          -> 'customer' ->> 'earned')::int, 2, '2 lattes earn 2 stamps, the croissant none');
select is((select res -> 'customer' ->> 'new' from placed where label = 'first')::boolean, true, 'the customer joined with that order');
select is((public.pos_find_customer('+971501234567') ->> 'stamps')::int, 2, 'found again with another way of writing the number');
select is((select count(*)::int from public.customers), 0, 'cashiers cannot list customers');

-- No phone: no stamps, no customer.
select is(pg_temp.sell('anon', null, '[["00000000-0000-0000-0000-0000000000c1", 1]]', '[["cash", 21]]') ->> 'customer', null, 'no phone, no stamp card');

-- A free drink needs enough stamps (3): 2 is not enough.
select throws_ok($$ select pg_temp.sell('early', '0501234567', '[["00000000-0000-0000-0000-0000000000c1", 1, [], true]]', '[]') $$,
                 'P0001', 'no_reward', 'no free drink before the card is full');
reset role;

-------------------------------------------------------------------------------
-- 3. Bonus and double stamps (owner)
-------------------------------------------------------------------------------
select pg_temp.act_as('cashier');
set local role authenticated;
select throws_ok($$ select public.give_stamps((select id from public.customers limit 1), 2, 'x') $$, 'P0001', 'Managers only', 'cashiers cannot give bonus stamps');
reset role;

select pg_temp.act_as('owner');
set local role authenticated;
select is((public.give_stamps((select id from public.customers where phone = '971501234567'), 2, 'Thank you') ->> 'stamps')::int, 4, 'owner gives 2 bonus stamps: 4');
select is((select count(*)::int from public.customers), 1, 'the owner can see customers');
reset role;

update public.cafe_settings set double_stamps_on = public.dubai_today();
select pg_temp.act_as('cashier');
set local role authenticated;
select is((pg_temp.sell('double', '0501234567', '[["00000000-0000-0000-0000-0000000000c1", 1]]', '[["card", 21]]') -> 'customer' ->> 'earned')::int,
          2, 'double stamps day: 1 latte earns 2');
select is(pg_temp.stamps('0501234567'), 6, 'now 6 stamps (2 free drinks)');

-------------------------------------------------------------------------------
-- 4. A free drink: the latte is free, the oat milk is still charged, and it does not earn a stamp
-------------------------------------------------------------------------------
select throws_like($$ select pg_temp.sell('bad', '0501234567', '[["00000000-0000-0000-0000-0000000000c2", 1, [], true]]', '[]') $$,
                   'reward_not_eligible%', 'a croissant cannot be the free drink');
select is((pg_temp.sell('free', '0501234567', '[["00000000-0000-0000-0000-0000000000c1", 1, ["00000000-0000-0000-0000-0000000000d2"], true]]', '[["cash", 3]]') ->> 'total')::numeric,
          3::numeric, 'free latte with oat: pays only the oat milk (3)');
select is(pg_temp.stamps('0501234567'), 3, 'the free drink used 3 stamps: 6 - 3 = 3');
reset role;
update public.cafe_settings set double_stamps_on = null;

-------------------------------------------------------------------------------
-- 5. Refund: stamps from the order are taken back, a free drink it used is given back
-------------------------------------------------------------------------------
select pg_temp.act_as('owner');
set local role authenticated;
select lives_ok($$ select public.set_my_pin('4321') $$, 'owner sets a PIN');
select lives_ok($$ select public.open_register(100) $$, 'drawer open');
reset role;
select pg_temp.act_as('cashier');
set local role authenticated;
select lives_ok($$ select public.refund_order((select id from placed where label = 'free'), '4321', 'test', false) $$, 'refund the free drink order');
select is(pg_temp.stamps('0501234567'), 6, 'refunded free drink: its 3 stamps come back');
select lives_ok($$ select public.refund_order((select id from placed where label = 'double'), '4321', 'test', false) $$, 'refund the double stamps order');
select is(pg_temp.stamps('0501234567'), 4, 'refunded order: its 2 stamps are taken back');
reset role;

-------------------------------------------------------------------------------
-- 6. Birthday: a free drink for the week, once a year, used before stamps
-------------------------------------------------------------------------------
update public.customers set birth_month = extract(month from public.dubai_today()), birth_day = extract(day from public.dubai_today()),
  birthday_messages = true where phone = '971501234567';
select is((select count(*)::int from public.birthday_gifts_due()), 1, 'birthday today: one gift given');
select is((select count(*)::int from public.birthday_gifts_due()), 0, 'not given twice in a year');
select is((public.pos_find_customer('0501234567') ->> 'birthday_gift')::boolean, true, 'the POS sees the birthday gift');
select pg_temp.act_as('cashier');
set local role authenticated;
select is((pg_temp.sell('bday', '0501234567', '[["00000000-0000-0000-0000-0000000000c1", 1, [], true]]', '[]') ->> 'total')::numeric, 0::numeric,
          'birthday latte is free');
select is(pg_temp.stamps('0501234567'), 4, 'the birthday drink did not use stamps');
select is((public.pos_find_customer('0501234567') ->> 'birthday_gift')::boolean, false, 'the birthday gift is used');
reset role;

-------------------------------------------------------------------------------
-- 7. Offline orders: stamps are added when the order arrives, and sending it twice adds them once
-------------------------------------------------------------------------------
select pg_temp.act_as('cashier');
set local role authenticated;
select lives_ok($$ select public.place_order(pg_temp.order_json('0559998888', '[["00000000-0000-0000-0000-0000000000c1", 1]]', '[["cash", 21]]')
  || jsonb_build_object('client_ref', '00000000-0000-0000-0000-00000000f001', 'offline', true)) $$, 'offline order with a new phone');
select lives_ok($$ select public.place_order(pg_temp.order_json('0559998888', '[["00000000-0000-0000-0000-0000000000c1", 1]]', '[["cash", 21]]')
  || jsonb_build_object('client_ref', '00000000-0000-0000-0000-00000000f001', 'offline', true)) $$, 'the same offline order sent again');
select is(pg_temp.stamps('0559998888'), 1, 'one stamp, not two');
reset role;

-------------------------------------------------------------------------------
-- 8. Delete my data: the customer goes, their receipts stay without their name
-------------------------------------------------------------------------------
update public.orders set customer_name = 'Sara' where customer_id = (select id from public.customers where phone = '971501234567');
select is(public.customer_forget((select link_token from public.customers where phone = '971501234567')), true, 'customer deletes their data');
select is((select count(*)::int from public.customers where phone = '971501234567'), 0, 'the customer is gone');
select is((select count(*)::int from public.orders o join placed p using (id) where p.label = 'first' and o.customer_id is null and o.customer_name is null),
          1, 'their receipt stays, without their name');
select is(public.customer_forget('not-a-token'), false, 'a wrong link deletes nothing');

select * from finish();
rollback;
