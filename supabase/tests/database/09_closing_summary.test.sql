-- Closing view: the day's income per channel and payment method, for every account.
-- Staff get totals only, for today and yesterday; managers any day.
-- Runs on a throwaway local database (`npm run test:db`). Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

-------------------------------------------------------------------------------
-- Fixtures: the first account becomes the owner; the second is a barista.
-------------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000009a1', 'owner9@test.local', '{"full_name":"Owner"}'),
  ('00000000-0000-0000-0000-0000000009a2', 'staff9@test.local', '{"full_name":"Barista"}');
insert into public.menu_items (id, name, category, selling_price) values
  ('00000000-0000-0000-0000-0000000009c1', 'Test Latte9', 'Coffee9', 20);
update public.channels set active = true where code in ('walk_in', 'talabat');

create function pg_temp.act_as(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', case who when 'owner' then '00000000-0000-0000-0000-0000000009a1' else '00000000-0000-0000-0000-0000000009a2' end,
    'role', 'authenticated')::text, true);
end $$;
create function pg_temp.sell(channel text, qty integer, method text) returns uuid language plpgsql as $$
declare r jsonb; price numeric;
begin
  select coalesce(cp.price, public.channel_price(20, c.price_multiplier, c.round_to)) into price
  from public.channels c left join public.channel_prices cp on cp.channel_id = c.id and cp.menu_item_id = '00000000-0000-0000-0000-0000000009c1'
  where c.code = channel;
  r := public.place_order(jsonb_build_object(
    'channel_id', (select id from public.channels where code = channel),
    'lines', jsonb_build_array(jsonb_build_object('menu_item_id', '00000000-0000-0000-0000-0000000009c1', 'qty', qty)),
    'payments', jsonb_build_array(jsonb_build_object('method', method, 'amount', price * qty))));
  return (r ->> 'id')::uuid;
end $$;
create temp table sold (label text primary key, id uuid);
grant all on sold to authenticated;

-------------------------------------------------------------------------------
-- Sales today: walk-in card 2 x 20, walk-in table QR (paid online) 1 x 20,
-- Talabat 1 (app), and a walk-in card sale that is refunded.
-------------------------------------------------------------------------------
select pg_temp.act_as('owner');
set local role authenticated;
insert into sold values ('card', pg_temp.sell('walk_in', 2, 'card'));
insert into sold values ('table', pg_temp.sell('walk_in', 1, 'app'));
insert into sold values ('talabat', pg_temp.sell('talabat', 1, 'app'));
insert into sold values ('refunded', pg_temp.sell('walk_in', 1, 'card'));
select public.refund_order((select id from sold where label = 'refunded'), null, 'test', false);
reset role;
update public.orders set table_no = '5' where id = (select id from sold where label = 'table');

create function pg_temp.summary(who text, d date) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.act_as(who);
  set local role authenticated;
  r := public.closing_summary(d);
  reset role;
  return r;
end $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Asia/Dubai')::date $$;

-------------------------------------------------------------------------------
-- Totals
-------------------------------------------------------------------------------
select is((pg_temp.summary('staff', pg_temp.today()) ->> 'orders')::int, 3, 'staff: 3 sales today (the refunded one left out)');
select is((pg_temp.summary('staff', pg_temp.today()) ->> 'sales')::numeric,
          60 + (select total from public.orders where id = (select id from sold where label = 'talabat')),
          'staff: income = 40 + 20 + the Talabat order');
select is((pg_temp.summary('staff', pg_temp.today()) -> 'refunds' ->> 'amount')::numeric, 20::numeric, 'refunds shown apart');
select is((select count(*)::int from jsonb_array_elements(pg_temp.summary('staff', pg_temp.today()) -> 'by_channel')
           where value ->> 'code' = 'walk_in'), 2, 'walk-in and table QR are separate lines');
select is((select (value ->> 'sales')::numeric from jsonb_array_elements(pg_temp.summary('staff', pg_temp.today()) -> 'by_channel')
           where value ->> 'code' = 'walk_in' and (value ->> 'table_qr')::boolean), 20::numeric, 'table QR line 20');
select is((select (value ->> 'amount')::numeric from jsonb_array_elements(pg_temp.summary('staff', pg_temp.today()) -> 'by_method')
           where value ->> 'method' = 'card'), 40::numeric, 'card nets out the refund: 40');

-------------------------------------------------------------------------------
-- Only totals, and only recent days for staff
-------------------------------------------------------------------------------
select ok(not (pg_temp.summary('staff', pg_temp.today()) ?| array['cost', 'commission', 'vat', 'by_item', 'by_staff']),
          'no cost, commission, VAT, items or staff in the summary');
select ok(pg_temp.summary('staff', pg_temp.today() - 1) is not null, 'staff can see yesterday (closing after midnight)');
select throws_like($$ select pg_temp.summary('staff', pg_temp.today() - 2) $$, 'Staff can see today and yesterday only', 'staff cannot see older days');
select ok(pg_temp.summary('owner', pg_temp.today() - 30) is not null, 'owner can see any day');
select set_config('request.jwt.claims', '{}', true);
select throws_like($$ select public.closing_summary(current_date) $$, 'Not allowed', 'no account, no summary');

select * from finish();
rollback;
