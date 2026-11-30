-- Crash alerts: grouped, owner only, rate limited, and only the app's server can report.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@test.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'manager@test.local');
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000000a2';

select ok(public.report_app_error('screen', '/orders/3f2a9c1b-0000-4000-8000-000000000001', 'Cannot read properties of undefined', null, '{}', null),
          'first crash sends an alert');
select ok(not public.report_app_error('screen', '/orders/9c1b3f2a-0000-4000-8000-000000000002', 'Cannot read properties of undefined', null, '{}', null),
          'the same crash on another order is grouped, no second alert');
select is((select count from public.app_errors), 2, 'grouped crash counts 2');
select is((select count(*)::int from public.notifications where kind = 'error' and user_id = '00000000-0000-0000-0000-0000000000a1'), 1, 'owner got one alert');
select is((select count(*)::int from public.notifications where kind = 'error' and user_id = '00000000-0000-0000-0000-0000000000a2'), 0, 'managers are not alerted');

update public.app_errors set notified_at = now() - interval '7 hours';
select ok(public.report_app_error('screen', '/orders/1', 'Cannot read properties of undefined', null, '{}', null),
          'still crashing 7 hours later: one reminder');

select ok(public.report_app_error('server', '/pos', 'boom ' || g, null, '{}', null), 'different crash ' || g) from generate_series(1, 19) g;
select ok(not public.report_app_error('server', '/pos', 'boom 99', null, '{}', null), 'no more than 20 alerts an hour');
select is((select count(*)::int from public.app_errors), 21, 'every crash is still recorded');

set local role authenticated;
select throws_ok($$ select public.report_app_error('screen', '/', 'x', null, '{}', null) $$, '42501', null, 'signed-in users cannot call it directly');
set local role anon;
select throws_ok($$ select public.report_app_error('screen', '/', 'x', null, '{}', null) $$, '42501', null, 'nor can anyone signed out');
reset role;

select * from finish();
rollback;
