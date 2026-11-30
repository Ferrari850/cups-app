-- Crash alerts: when a screen crashes (in the browser or on the server), the app records it here
-- and tells the owner in Notifications. The same crash is grouped: one alert, then at most one
-- more every 6 hours while it keeps happening, and never more than 20 alerts an hour in total.
-- Applied automatically by the "Database update" GitHub workflow when this file reaches main.

begin;

create table if not exists public.app_errors (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,          -- same place + same message = same crash
  source text not null check (source in ('screen', 'server')),
  path text,
  message text not null,
  digest text,                               -- Next.js error id, matches the Vercel logs
  detail jsonb not null default '{}',        -- stack, browser, etc.
  last_user uuid references public.profiles (id) on delete set null,
  count integer not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  notified_at timestamptz
);
create index if not exists app_errors_last_seen on public.app_errors (last_seen desc);

alter table public.app_errors enable row level security;
drop policy if exists "owner reads errors" on public.app_errors;
create policy "owner reads errors" on public.app_errors for select to authenticated using (public.is_owner());

-- Called by the app's server only (service role). Returns true when an alert went out, so the
-- server can also send it to the optional outside alert (ALERT_WEBHOOK_URL).
create or replace function public.report_app_error(
  p_source text, p_path text, p_message text, p_digest text, p_detail jsonb, p_user uuid
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_path text := left(coalesce(p_path, ''), 300);
  -- /orders/3f2a... and /orders/9c1b... are the same screen
  v_screen text := regexp_replace(v_path, '/[0-9a-f-]{8,}|/[0-9]+', '/:id', 'gi');
  v_msg text := left(coalesce(nullif(trim(p_message), ''), 'Unknown error'), 1000);
  v_fp text := md5(p_source || '|' || v_screen || '|' || left(v_msg, 200));
  e public.app_errors;
  recent integer;
begin
  if p_source not in ('screen', 'server') then raise exception 'bad_source'; end if;

  insert into public.app_errors (fingerprint, source, path, message, digest, detail, last_user)
  values (v_fp, p_source, v_path, v_msg, left(p_digest, 100), coalesce(p_detail, '{}'),
          (select id from public.profiles where id = p_user))
  on conflict (fingerprint) do update
    set count = app_errors.count + 1, last_seen = now(), path = excluded.path,
        digest = coalesce(excluded.digest, app_errors.digest), detail = excluded.detail,
        last_user = coalesce(excluded.last_user, app_errors.last_user)
  returning * into e;

  if e.notified_at is not null and e.notified_at > now() - interval '6 hours' then return false; end if;
  select count(*) into recent from public.app_errors where notified_at > now() - interval '1 hour';
  if recent >= 20 then return false; end if;

  update public.app_errors set notified_at = now() where id = e.id;
  insert into public.notifications (user_id, kind, title, body, link)
  select p.id, 'error', 'app_error',
         left(v_path || ' · ' || v_msg, 300) || case when e.count > 1 then ' (×' || e.count || ')' else '' end,
         case when p_source = 'screen' and v_path like '/%' then v_path end
  from public.profiles p where p.role = 'owner' and p.active;

  -- Keep three months.
  delete from public.app_errors where last_seen < now() - interval '90 days';
  return true;
end $$;

revoke execute on function public.report_app_error(text, text, text, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.report_app_error(text, text, text, text, jsonb, uuid) to service_role;

commit;
