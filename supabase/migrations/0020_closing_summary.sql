-- Closing view: the day's income per sales channel and per payment method, for everyone who
-- closes the cafe at night (staff included). Only totals: no orders, items, costs, margins,
-- commission or VAT. Staff can see today and yesterday (Dubai business days, so a closing
-- after midnight still reaches the evening's sales); owners and managers can see any day.
-- Table QR orders are walk-in orders with a table number; they are listed as their own line.

create or replace function public.closing_summary(p_day date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  today date := (now() at time zone 'Asia/Dubai')::date;
  res jsonb;
begin
  if public.my_role() is null then raise exception 'Not allowed'; end if;
  if not public.is_manager() and (p_day is null or p_day < today - 1 or p_day > today) then
    raise exception 'Staff can see today and yesterday only';
  end if;

  with o as (
    select o.*, c.code, c.name, c.name_ar, c.sort
    from public.orders o join public.channels c on c.id = o.channel_id
    where o.business_date = p_day
  ), sold as (
    select * from o where status <> 'cancelled'
  )
  select jsonb_build_object(
    'day', p_day,
    'orders', (select count(*) from sold),
    'sales', (select coalesce(sum(total), 0) from sold),
    'refunds', (select jsonb_build_object('orders', count(*), 'amount', coalesce(sum(refunded), 0))
                from o where status = 'cancelled'),
    'by_channel', (select coalesce(jsonb_agg(x order by x.sort, x.table_qr), '[]') from (
        select code, name, name_ar, sort, (table_no is not null) as table_qr,
               count(*) as orders, sum(total) as sales
        from sold group by code, name, name_ar, sort, (table_no is not null)) x),
    -- Net per method: a refund adds a negative payment to the same order, so it nets out here.
    'by_method', (select coalesce(jsonb_agg(x order by x.method), '[]') from (
        select py.method, sum(py.amount) as amount
        from public.payments py join o on o.id = py.order_id
        group by py.method) x)
  ) into res;
  return res;
end $$;

revoke execute on function public.closing_summary(date) from public, anon;
grant execute on function public.closing_summary(date) to authenticated;
