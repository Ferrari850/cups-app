import Link from "next/link";
import { getSession } from "@/lib/session";
import { fmtDay, fmtTime, fmtDate, TZ } from "@/lib/format";
import { Empty, Panel } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import ManagerDashboard from "./dashboard";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { supabase, profile, t, locale, isManager } = await getSession();
  const sp = await searchParams;
  const now = new Date().toISOString();

  const [{ data: shifts }, { data: myEvents }] = isManager ? [{ data: [] }, { data: [] }] : await Promise.all([
    supabase
      .from("shifts")
      .select("id, starts_at, ends_at, station")
      .eq("staff_id", profile.id)
      .gte("ends_at", now)
      .order("starts_at")
      .limit(5),
    supabase
      .from("event_staff")
      .select("duty, events!inner(id, title, starts_at, location)")
      .eq("staff_id", profile.id)
      .gte("events.starts_at", now)
      .limit(5),
  ]);

  type EventRow = { duty: string | null; events: { id: string; title: string; starts_at: string; location: string | null } };
  const events = ((myEvents ?? []) as unknown as EventRow[]).sort((x, y) => x.events.starts_at.localeCompare(y.events.starts_at));

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(new Date()));
  const greeting = hour < 5 ? t.goodEvening : hour < 12 ? t.goodMorning : hour < 18 ? t.goodAfternoon : t.goodEvening;

  const actions: { href: string; icon: IconName; title: string; sub?: string; n?: number }[] = [
    { href: "/pos", icon: "cart", title: t.till, sub: t.newOrder },
    { href: "/bar", icon: "cup", title: t.barDisplay, sub: t.orders },
    { href: "/schedule?view=mine", icon: "calendar", title: t.schedule, sub: t.myShifts },
    { href: "/events", icon: "star", title: t.events, sub: t.upcoming },
    { href: "/swaps", icon: "swap", title: t.swaps, sub: t.requestSwap },
    { href: "/notifications", icon: "bell", title: t.notifications, sub: t.more },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end md:mb-6 justify-between gap-3">
        <div>
          <h1 className="h1">
            {greeting}, {profile.full_name.split(" ")[0]}
          </h1>
          <p className="mt-0.5 text-sm text-bean-600">{fmtDate(new Date(), locale, { weekday: "long", year: "numeric" })}</p>
        </div>
      </div>

      {isManager ? (
        <ManagerDashboard supabase={supabase} t={t} locale={locale} range={sp.range === "7d" || sp.range === "month" ? sp.range : "today"} />
      ) : (
      <div className="grid gap-4 @2xl:grid-cols-2">
        {/* Shortcuts as one compact list: a short name with a plain line icon, two columns when there's room. */}
        <section className="@2xl:col-span-2">
          <h2 className="eyebrow mb-2 px-1">{t.quickActions}</h2>
          <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-bean-200 bg-bean-200 @xl:grid-cols-3 @4xl:grid-cols-6">
            {actions.map((a) => (
              <li key={a.href + a.title} className="bg-surface">
                <Link href={a.href} className="flex h-full min-h-14 items-center gap-3 px-3.5 py-3 transition-colors hover:bg-bean-50 active:bg-bean-50">
                  <Icon name={a.icon} className="h-5 w-5 shrink-0 text-accent-ink" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-bean-900">{a.title}</span>
                    <span className="block truncate text-xs text-bean-600">{a.n !== undefined ? <span className="num">{a.n}</span> : a.sub}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <Panel title={t.myNextShifts} aside={<Link href="/schedule" className="font-medium hover:text-accent-ink">{t.seeAll}</Link>}>
          {shifts?.length ? (
            <ul className="-mx-4 -mb-4 divide-y divide-bean-100 border-t border-bean-100">
              {shifts.map((s, i) => (
                <li key={s.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${i === 0 ? "bg-accent-soft/60" : ""}`}>
                  <div className="min-w-0">
                    <div className="truncate font-medium">{fmtDay(s.starts_at, locale)}</div>
                    {s.station && <div className="truncate text-xs text-bean-600">{s.station}</div>}
                  </div>
                  <div className={`num shrink-0 text-base font-semibold ${i === 0 ? "text-accent-ink" : "text-bean-800"}`}>
                    {fmtTime(s.starts_at, locale)}–{fmtTime(s.ends_at, locale)}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t.noShifts}</Empty>
          )}
        </Panel>

        <Panel title={t.myEvents} aside={<Link href="/events" className="font-medium hover:text-accent-ink">{t.seeAll}</Link>}>
          {events.length ? (
            <ul className="-mx-4 -mb-4 divide-y divide-bean-100 border-t border-bean-100">
              {events.map((e) => (
                <li key={e.events.id}>
                  <Link href={`/events/${e.events.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-bean-50">
                    <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-bean-200 leading-none text-bean-800">
                      <span className="num text-base font-semibold">{fmtDate(e.events.starts_at, locale, { month: undefined })}</span>
                      <span className="mt-0.5 text-[10px] font-medium text-bean-500 uppercase">{fmtDate(e.events.starts_at, locale, { day: undefined })}</span>
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-medium">{e.events.title}</div>
                      <div className="truncate text-xs text-bean-600">
                        {fmtDate(e.events.starts_at, locale, { weekday: "short" })} · <span className="num">{fmtTime(e.events.starts_at, locale)}</span>
                        {e.duty && <> · {e.duty}</>}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t.noEvents}</Empty>
          )}
        </Panel>
      </div>
      )}
    </>
  );
}
