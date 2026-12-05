-- Owner only: delete an order completely (for test orders).
-- Unlike a refund, the order disappears from sales, reports, the closing and the cash drawer.
-- Stock comes back (its sale movements are removed), stamps and the customer's visit are taken back,
-- and a customer who joined with this order and has nothing else is removed too.
-- Every deletion is written to order_deletions with a copy of the order, so it can be explained later.

create table if not exists public.order_deletions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  invoice_no bigint,
  ticket_no integer,
  business_date date,
  total numeric(12, 2),
  snapshot jsonb not null,                    -- the order, its lines and payments as they were
  deleted_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz not null default now()
);
create index if not exists order_deletions_at on public.order_deletions (deleted_at desc);

alter table public.order_deletions enable row level security;
drop policy if exists "owner order deletions" on public.order_deletions;
create policy "owner order deletions" on public.order_deletions for select to authenticated using (public.is_owner());

create or replace function public.delete_order(p_order uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  o public.orders;
  v_net integer;
  v_birthday boolean;
  v_other_orders integer;
  v_other_events integer;
  v_cust_created timestamptz;
begin
  if not public.is_owner() then raise exception 'owner_only'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'order_not_found'; end if;

  insert into public.order_deletions (order_id, invoice_no, ticket_no, business_date, total, snapshot, deleted_by)
  values (o.id, o.invoice_no, o.ticket_no, o.business_date, o.total,
    jsonb_build_object(
      'order', to_jsonb(o),
      'lines', (select coalesce(jsonb_agg(to_jsonb(l) order by l.sort), '[]') from public.order_lines l where l.order_id = o.id),
      'payments', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.payments p where p.order_id = o.id)),
    auth.uid());

  -- Stamp card: take back what this order gave or used, and the visit it counted.
  if o.customer_id is not null then
    select coalesce(sum(stamps), 0), coalesce(bool_or(kind = 'birthday'), false) into v_net, v_birthday
      from public.stamp_events where order_id = o.id;
    delete from public.stamp_events where order_id = o.id;
    -- A refund already gave a used birthday gift back.
    if v_birthday and o.status <> 'cancelled' then
      update public.customers set birthday_gift_until = greatest(coalesce(birthday_gift_until, public.dubai_today()), public.dubai_today())
        where id = o.customer_id;
    end if;
    update public.customers
      set stamps = greatest(stamps - v_net, 0),
          visits = greatest(visits - 1, 0),
          last_visit_at = (select max(created_at) from public.orders where customer_id = o.customer_id and id <> o.id)
      where id = o.customer_id;

    -- The customer joined with this order and has no other orders or stamps: remove them too.
    select count(*) into v_other_orders from public.orders where customer_id = o.customer_id and id <> o.id;
    select count(*) into v_other_events from public.stamp_events where customer_id = o.customer_id;
    select created_at into v_cust_created from public.customers where id = o.customer_id;
    if v_other_orders = 0 and v_other_events = 0 and v_cust_created >= o.created_at - interval '5 minutes' then
      update public.orders set customer_id = null where id = o.id;
      delete from public.customers where id = o.customer_id;
    end if;
  end if;

  -- Stock is the sum of movements: removing the order's movements puts the stock back as it was.
  delete from public.stock_movements where order_id = o.id;
  -- Table and drive-thru orders only point at the order (set null on delete), so remove them here.
  delete from public.table_orders where order_id = o.id;
  -- Lines, payments and the prize draw entry go with the order.
  delete from public.orders where id = o.id;
end $$;
revoke all on function public.delete_order(uuid) from public, anon;
grant execute on function public.delete_order(uuid) to authenticated;
