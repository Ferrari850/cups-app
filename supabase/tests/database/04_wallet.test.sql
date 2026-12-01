-- Wallet card checks: which cards the wallet job sends, and that the signing key is server only.
-- Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into public.customers (id, phone, name) values
  ('00000000-0000-0000-0000-0000000000c1', '971599990001', 'In a wallet'),
  ('00000000-0000-0000-0000-0000000000c2', '971599990002', 'No wallet');

select is((select count(*)::int from public.wallet_due(10)), 0, 'new customers with no wallet are not sent');
select is((select count(*)::int from public.customers where wallet_pushed_at is null and id::text like '%c_'), 0,
          '...and are marked as sent');

insert into public.wallet_registrations (device_id, customer_id, push_token)
  values ('iphone-1', '00000000-0000-0000-0000-0000000000c1', 'abc123abc123');
update public.customers set wallet_changed_at = wallet_changed_at - interval '1 minute',
                            wallet_pushed_at = wallet_changed_at - interval '1 minute';
update public.customers set stamps = stamps + 2;
select results_eq('select id from public.wallet_due(10)', $$values ('00000000-0000-0000-0000-0000000000c1'::uuid)$$,
                  'new stamps: only the card in a wallet is sent');

update public.customers set wallet_pushed_at = wallet_changed_at;
update public.customers set visits = visits + 1, last_visit_at = now();
select is((select count(*)::int from public.wallet_due(10)), 0, 'a visit alone does not change the card');

update public.customers set wallet_message = 'Hello' where id = '00000000-0000-0000-0000-0000000000c1';
select is((select count(*)::int from public.wallet_due(10)), 1, 'a message changes the card');

delete from public.customers where id = '00000000-0000-0000-0000-0000000000c1';
select is((select count(*)::int from public.wallet_registrations), 0, 'deleting a customer removes their wallet registrations');

set local role authenticated;
select throws_ok('select * from public.wallet_config', '42501', null, 'signed-in staff cannot read the signing key');
select throws_ok('select * from public.wallet_registrations', '42501', null, 'or the iPhone push tokens');
select throws_ok('select * from public.wallet_due(10)', '42501', null, 'or run the wallet job');
reset role;

select * from finish();
rollback;
