-- Delivery robot: an Android tablet in the shop runs the Talabat, Beanz and Falik partner apps.
-- The Cups Robot helper app on it reads each new order from the screen and sends it to the app's
-- server (/api/robot/ingest), which reads it with Claude and matches it to the menu.
--
--   * Sure matches (exact menu or add-on name, or a name a person matched before) are placed by
--     themselves: they go to the bar and kitchen screens, stock, costs and reports, on the right
--     channel and at that channel's prices, paid by 'app'.
--   * Anything unsure (a name it can't match, a total that doesn't add up, a list cut off) waits in
--     the POS under "Delivery orders to check". Staff pick the right item once; the robot remembers
--     it (delivery_aliases) and places it by itself next time.
--   * Each app order number is entered once, however often the tablet sends the screen.
--   * Tablets are paired with a one-time code from More > Delivery robot; they hold a token, never a
--     staff password.
--
-- Applied automatically by the "Database update" workflow on merge.
begin;

-------------------------------------------------------------------------------
-- Tablets
-------------------------------------------------------------------------------
create table if not exists public.robot_devices (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Tablet',
  token_hash text unique,              -- sha256 of the tablet's token (the token itself is only on the tablet)
  pair_code text,                      -- 6 digits, shown once in More > Delivery robot
  pair_expires timestamptz,
  paired_at timestamptz,
  last_seen_at timestamptz,
  last_error text,
  app_version text,
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists robot_devices_pair_code on public.robot_devices (pair_code) where pair_code is not null;

-------------------------------------------------------------------------------
-- Orders the robot read
-------------------------------------------------------------------------------
create table if not exists public.delivery_orders (
  id uuid primary key default gen_random_uuid(),   -- becomes orders.client_ref: placed once
  channel_id uuid not null references public.channels (id),
  platform_ref text not null,                      -- the app's order number
  status text not null default 'review',
  reasons text[] not null default '{}',            -- why it waits for a person
  customer_name text,
  platform_total numeric(10, 2),                   -- the total the app showed
  our_total numeric(10, 2),                        -- the same items at our prices for that channel
  parsed jsonb not null default '{}',              -- what the robot read
  lines jsonb not null default '[]',               -- matched: [{menu_item_id, qty, options, note, app_reward, source}]
  screen_text text,                                -- the last screen it read, for checking
  cancelled boolean not null default false,        -- the app later showed it cancelled
  order_id uuid references public.orders (id) on delete set null,
  device_id uuid references public.robot_devices (id) on delete set null,
  handled_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (channel_id, platform_ref)
);
do $$ begin
  alter table public.delivery_orders add constraint delivery_orders_status_check check (status in ('review', 'placed', 'ignored'));
exception when duplicate_object then null; end $$;
create index if not exists delivery_orders_review on public.delivery_orders (created_at) where status = 'review';
create index if not exists delivery_orders_recent on public.delivery_orders (created_at desc);

-- Names in the apps matched to the menu by a person: next time the robot places them by itself.
create table if not exists public.delivery_aliases (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels (id) on delete cascade,
  kind text not null check (kind in ('item', 'option', 'note')),   -- note: not an add-on, keep it as a note
  source text not null,                            -- the app's name, normalized by the app (normName in robot-match.ts)
  menu_item_id uuid references public.menu_items (id) on delete cascade,
  option_id uuid references public.modifier_options (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (channel_id, kind, source),
  check ((kind = 'item' and menu_item_id is not null) or (kind = 'option' and option_id is not null) or kind = 'note')
);

-- Screens already read (so the same screen is never sent to Claude twice). Server only.
create table if not exists public.robot_snapshots (
  hash text primary key,
  created_at timestamptz not null default now()
);

-- Place sure orders by themselves (off = every order waits in the POS for a tap).
alter table public.cafe_settings add column if not exists robot_auto boolean not null default true;

alter table public.robot_devices enable row level security;
alter table public.delivery_orders enable row level security;
alter table public.delivery_aliases enable row level security;
alter table public.robot_snapshots enable row level security;

drop policy if exists "mgr robot devices" on public.robot_devices;
create policy "mgr robot devices" on public.robot_devices for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
drop policy if exists "delivery orders visible" on public.delivery_orders;
create policy "delivery orders visible" on public.delivery_orders for select to authenticated
  using (public.my_role() is not null);
drop policy if exists "delivery aliases visible" on public.delivery_aliases;
create policy "delivery aliases visible" on public.delivery_aliases for select to authenticated
  using (public.my_role() is not null);
drop policy if exists "mgr delivery aliases" on public.delivery_aliases;
create policy "mgr delivery aliases" on public.delivery_aliases for delete to authenticated
  using (public.is_manager());
-- Only what the screens need (row level security decides which rows). Writes go through the
-- functions below or the app's server.
revoke all on public.robot_devices, public.delivery_orders, public.delivery_aliases, public.robot_snapshots from anon, authenticated;
grant select, insert, update, delete on public.robot_devices to authenticated;
grant select on public.delivery_orders to authenticated;
grant select, delete on public.delivery_aliases to authenticated;

-------------------------------------------------------------------------------
-- Place a delivery order: by the robot (app's server, service role) or by staff after checking it.
--   p_lines: [{menu_item_id, qty, options: [option ids], note, app_reward}] (null = the robot's lines)
--   p_learn: [{kind: 'item'|'option'|'note', source, menu_item_id | option_id}] names to remember
-- Recorded on the order's channel at that channel's prices, paid by 'app' for the full total. The
-- app already took the order, so an item switched off or sold out here is still recorded.
-- Safe to call twice: the second call gives back the same order.
-------------------------------------------------------------------------------
create or replace function public.delivery_order_place(p_id uuid, p_lines jsonb default null, p_learn jsonb default '[]')
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  d public.delivery_orders;
  ch public.channels;
  v_robot boolean := auth.uid() is null;     -- only the service role gets here without a user
  v_owner uuid;
  v_lines jsonb;
  r jsonb;
  l jsonb;
  oid uuid;
  v_total numeric;
begin
  if not v_robot and public.my_role() is null then raise exception 'Not allowed'; end if;

  select * into d from public.delivery_orders where id = p_id for update;
  if d.id is null then raise exception 'not_found'; end if;
  if d.order_id is not null then return jsonb_build_object('id', d.order_id, 'duplicate', true); end if;
  if v_robot and d.status <> 'review' then raise exception 'not_waiting'; end if;
  select * into ch from public.channels where id = d.channel_id;

  v_lines := coalesce(p_lines, d.lines);
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then raise exception 'empty_order'; end if;
  for l in select * from jsonb_array_elements(v_lines) loop
    if nullif(l ->> 'menu_item_id', '') is null then raise exception 'unmatched_line'; end if;
  end loop;

  if v_robot then
    -- The sale is made in the owner's name, like the paid table orders (place_order needs a staff member).
    select id into v_owner from public.profiles where role = 'owner' and active order by created_at limit 1;
    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  end if;

  r := public.place_order(jsonb_build_object(
    'channel_id', d.channel_id,
    'client_ref', d.id,
    'offline', true,     -- already accepted in the app: record it even if sold out or switched off here
    'lines', (select jsonb_agg(jsonb_build_object(
                'menu_item_id', x ->> 'menu_item_id',
                'qty', greatest(1, least(99, coalesce((x ->> 'qty')::int, 1))),
                'options', coalesce(x -> 'options', '[]'::jsonb),
                'note', nullif(left(trim(coalesce(x ->> 'note', '')), 200), ''),
                'app_reward', coalesce((x ->> 'app_reward')::boolean, false) and ch.app_rewards))
              from jsonb_array_elements(v_lines) x),
    'payments', '[]'::jsonb,
    'customer_name', d.customer_name,
    'external_ref', ch.name || ' #' || d.platform_ref,
    'notes', case when v_robot then 'Entered by the delivery robot' else 'Delivery robot, checked by staff' end));
  oid := (r ->> 'id')::uuid;

  -- Paid through the app: one 'app' payment for exactly the order's total.
  if coalesce((r ->> 'duplicate')::boolean, false) is false then
    select total into v_total from public.orders where id = oid;
    if v_total > 0 then
      insert into public.payments (order_id, method, amount, register_id, created_by)
      values (oid, 'app', v_total, (select id from public.registers where closed_at is null), auth.uid());
    end if;
  end if;

  -- Remember the names a person matched.
  if not v_robot then
    insert into public.delivery_aliases (channel_id, kind, source, menu_item_id, option_id)
    select d.channel_id, x ->> 'kind', left(trim(x ->> 'source'), 200),
           case when x ->> 'kind' = 'item' then nullif(x ->> 'menu_item_id', '')::uuid end,
           case when x ->> 'kind' = 'option' then nullif(x ->> 'option_id', '')::uuid end
    from jsonb_array_elements(coalesce(p_learn, '[]'::jsonb)) x
    where x ->> 'kind' in ('item', 'option', 'note') and trim(coalesce(x ->> 'source', '')) <> ''
      and ((x ->> 'kind' = 'item' and nullif(x ->> 'menu_item_id', '') is not null)
        or (x ->> 'kind' = 'option' and nullif(x ->> 'option_id', '') is not null)
        or x ->> 'kind' = 'note')
    on conflict (channel_id, kind, source) do update
      set menu_item_id = excluded.menu_item_id, option_id = excluded.option_id, created_by = auth.uid(), created_at = now();
  end if;

  update public.delivery_orders
    set status = 'placed', order_id = oid, lines = v_lines, our_total = (select total from public.orders where id = oid),
        handled_by = case when v_robot then null else auth.uid() end, updated_at = now()
    where id = p_id;
  return r;
end $$;
revoke all on function public.delivery_order_place(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.delivery_order_place(uuid, jsonb, jsonb) to authenticated, service_role;

-- Not a real order (a test, a duplicate the app shows twice, or entered by hand already).
create or replace function public.delivery_order_ignore(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if public.my_role() is null then raise exception 'Not allowed'; end if;
  update public.delivery_orders set status = 'ignored', handled_by = auth.uid(), updated_at = now()
    where id = p_id and status = 'review';
end $$;
revoke all on function public.delivery_order_ignore(uuid) from public, anon;
grant execute on function public.delivery_order_ignore(uuid) to authenticated;

-- Live updates for the POS list.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'delivery_orders') then
    alter publication supabase_realtime add table public.delivery_orders;
  end if;
end $$;

commit;
