import Link from "next/link";
import SwipeNav from "@/components/swipe-nav";
import { getSession } from "@/lib/session";
import { addDays, dubaiDate, dubaiInstant, fmtDate, fmtDay, fmtTime, hoursBetween, weekStart } from "@/lib/format";
import { Empty } from "@/components/ui";
import SubmitButton from "@/components/submit-button";
import { Icon } from "@/components/icons";
import AddShift from "./add-shift";
import { copyWeek, deleteShift } from "./actions";

type Shift = {
  id: string;
  staff_id: string;
  starts_at: string;
  ends_at: string;
  station: string | null;
  notes: string | null;
  profiles: { full_name: string } | null;
};

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ week?: string; view?: string }> }) {
  const { supabase, profile, t, locale, isManager } = await getSession();
  const sp = await searchParams;
  const week = weekStart(sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? sp.week : dubaiDate());
  const mine = sp.view === "mine";
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));

  let q = supabase
    .from("shifts")
    .select("id, staff_id, starts_at, ends_at, station, notes, profiles!shifts_staff_id_fkey(full_name)")
    .gte("starts_at", dubaiInstant(week, "00:00"))
    .lt("starts_at", dubaiInstant(addDays(week, 7), "00:00"))
    .order("starts_at");
  if (mine) q = q.eq("staff_id", profile.id);
  const [{ data }, { data: staff }] = await Promise.all([
    q,
    isManager
      ? supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name")
      : Promise.resolve({ data: null }),
  ]);
  const shifts = (data ?? []) as unknown as Shift[];

  const byDay = new Map<string, Shift[]>(days.map((d) => [d, []]));
  for (const s of shifts) byDay.get(dubaiDate(new Date(s.starts_at)))?.push(s);

  const hours = new Map<string, { name: string; h: number }>();
  for (const s of shifts) {
    const cur = hours.get(s.staff_id) ?? { name: s.profiles?.full_name ?? "", h: 0 };
    cur.h += hoursBetween(s.starts_at, s.ends_at);
    hours.set(s.staff_id, cur);
  }

  const today = dubaiDate();
  const link = (w: string, v = sp.view) => `/schedule?week=${w}${v ? `&view=${v}` : ""}`;

  // Week grid rows: everyone with a shift this week, plus (for managers) everyone else on the team.
  const people = new Map<string, string>();
  for (const s of shifts) people.set(s.staff_id, s.profiles?.full_name ?? "");
  if (isManager && !mine) for (const p of staff ?? []) if (!people.has(p.id)) people.set(p.id, p.full_name);
  const rows = [...people.entries()].sort((x, y) => x[1].localeCompare(y[1]));
  const cell = new Map<string, Shift[]>();
  for (const s of shifts) {
    const k = `${s.staff_id}|${dubaiDate(new Date(s.starts_at))}`;
    cell.set(k, [...(cell.get(k) ?? []), s]);
  }

  const shiftActions = (s: Shift, compact = false) => {
    const isMine = s.staff_id === profile.id;
    const future = new Date(s.starts_at) > new Date();
    return (
      <>
        {isMine && future && (
          <Link href={`/swaps/new?shift=${s.id}`} className={compact ? "icon-btn h-7! w-7! coarse:h-11! coarse:w-11!" : "btn-secondary btn-sm"} title={t.requestSwap} aria-label={t.requestSwap}>
            <Icon size="sm" name="swap" />
            {!compact && t.requestSwap}
          </Link>
        )}
        {isManager && (
          <form action={deleteShift}>
            <input type="hidden" name="id" value={s.id} />
            <SubmitButton className={`${compact ? "icon-btn h-7! w-7! coarse:h-11! coarse:w-11!" : "icon-btn"} text-bean-500 hover:text-danger-ink`} confirmText={t.areYouSure} label={t.delete}>
              <Icon size="sm" name="trash" />
            </SubmitButton>
          </form>
        )}
      </>
    );
  };

  return (
    <SwipeNav prev={link(addDays(week, -7))} next={link(addDays(week, 7))}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 md:mb-5">
        <h1 className="h1">{t.schedule}</h1>
        <div className="seg">
          <Link href={link(week, "")} className={`seg-item ${!mine ? "seg-on" : ""}`}>{t.everyone}</Link>
          <Link href={link(week, "mine")} className={`seg-item ${mine ? "seg-on" : ""}`}>{t.myShifts}</Link>
        </div>
      </div>

      {/* Toolbar: week picker, then the manager's buttons. Wraps to two lines on a phone. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-1 items-center rounded-lg border border-line bg-surface sm:flex-none">
          <Link href={link(addDays(week, -7))} className="icon-btn" aria-label={t.prevWeek} data-tip={t.prevWeek}>
            <Icon name="chevron" className="rotate-180 rtl:rotate-0" />
          </Link>
          <span className="num flex-1 px-2 text-center text-sm font-medium whitespace-nowrap sm:min-w-40">
            {fmtDate(days[0] + "T12:00:00Z", locale)} – {fmtDate(days[6] + "T12:00:00Z", locale)}
          </span>
          <Link href={link(addDays(week, 7))} className="icon-btn" aria-label={t.nextWeek} data-tip={t.nextWeek}>
            <Icon name="chevron" className="rtl:rotate-180" />
          </Link>
        </div>
        {week !== weekStart(today) && (
          <Link href={link(weekStart(today))} className="btn-secondary">{t.thisWeek}</Link>
        )}
        {isManager && (
          <div className="flex w-full gap-2 sm:ms-auto sm:w-auto">
            {shifts.length === 0 && (
              <form action={copyWeek}>
                <input type="hidden" name="week" value={week} />
                <SubmitButton className="btn-secondary">{t.copyLastWeek}</SubmitButton>
              </form>
            )}
            <AddShift t={t} staff={staff ?? []} days={days} locale={locale} />
          </div>
        )}
      </div>

      {/* Wide screens: the whole week as a grid, people down the side, days across, weekly hours at the end. */}
      {rows.length > 0 && (
        <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface shadow-card @4xl:block">
          <table className="w-full min-w-[56rem] table-fixed border-collapse text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="th w-40 ps-4">{t.staffMember}</th>
                {days.map((d) => (
                  <th key={d} className={`th ${d === today ? "text-accent-ink" : ""}`}>
                    <span className="block">{fmtDate(d + "T12:00:00Z", locale, { weekday: "short", day: undefined, month: undefined })}</span>
                    <span className={`num text-sm font-semibold ${d === today ? "text-accent-ink" : "text-bean-900"}`}>{fmtDate(d + "T12:00:00Z", locale, { month: undefined })}</span>
                  </th>
                ))}
                <th className="th w-16 pe-4 text-end">{t.hours}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {rows.map(([id, name]) => (
                <tr key={id} className={id === profile.id ? "bg-accent-soft/40" : ""}>
                  <td className="truncate px-4 py-2 font-medium">{name}</td>
                  {days.map((d) => (
                    <td key={d} className={`px-1.5 py-1.5 align-top ${d === today ? "bg-bean-50" : ""}`}>
                      {(cell.get(`${id}|${d}`) ?? []).map((s) => (
                        <div key={s.id} className="group relative mb-1 rounded-md border border-line bg-surface px-2 py-1 last:mb-0">
                          <div className="num text-label font-medium whitespace-nowrap">{fmtTime(s.starts_at, locale)}–{fmtTime(s.ends_at, locale)}</div>
                          {(s.station || s.notes) && <div className="truncate text-xs text-bean-600">{[s.station, s.notes].filter(Boolean).join(" · ")}</div>}
                          <div className="-me-1 flex justify-end empty:hidden fine:absolute fine:end-0.5 fine:top-0.5 fine:me-0 fine:rounded-md fine:bg-surface fine:opacity-0 fine:shadow-raised fine:group-focus-within:opacity-100 fine:group-hover:opacity-100">
                            {shiftActions(s, true)}
                          </div>
                        </div>
                      ))}
                    </td>
                  ))}
                  <td className="num px-4 py-2 text-end text-bean-700">
                    {hours.has(id) ? Math.round(hours.get(id)!.h * 10) / 10 : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Phones and narrow tablets: day by day. */}
      <div className={`list ${rows.length > 0 ? "@4xl:hidden" : ""}`}>
        {days.map((d) => {
          const list = byDay.get(d)!;
          return (
            <section key={d} className={d === today ? "bg-accent-soft/40" : ""}>
              <h2 className="flex items-center gap-2 px-4 pt-3 pb-1 text-sm font-semibold">
                {fmtDay(d + "T12:00:00Z", locale)}
                {d === today && <span className="badge bg-accent-soft text-accent-ink">{t.today}</span>}
              </h2>
              {list.length === 0 ? (
                <p className="px-4 pb-3 text-sm text-bean-500">{mine ? t.off : "—"}</p>
              ) : (
                <ul className="pb-1">
                  {list.map((s) => {
                    const isMine = s.staff_id === profile.id;
                    return (
                      <li key={s.id} className="flex min-h-12 items-center justify-between gap-2 px-4 py-1.5">
                        <div className="min-w-0">
                          <div className={`flex items-center gap-1.5 truncate ${isMine ? "font-semibold" : ""}`}>
                            {isMine && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />}
                            {s.profiles?.full_name}
                          </div>
                          {(s.station || s.notes) && (
                            <div className="truncate text-xs text-bean-600">{[s.station, s.notes].filter(Boolean).join(" · ")}</div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="num me-1 text-sm font-medium">
                            {fmtTime(s.starts_at, locale)}–{fmtTime(s.ends_at, locale)}
                          </span>
                          {shiftActions(s)}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {isManager && hours.size > 0 && !mine && (
        <section className="card mt-4 @4xl:hidden">
          <h2 className="eyebrow mb-3">{t.hours}</h2>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
            {[...hours.values()]
              .sort((a, b) => b.h - a.h)
              .map((x) => (
                <li key={x.name} className="flex justify-between">
                  <span className="truncate">{x.name}</span>
                  <span className="num font-medium">{Math.round(x.h * 10) / 10}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
      {shifts.length === 0 && !isManager && <div className="mt-4"><Empty icon="calendar" title={t.emptyShiftsTitle}>{t.emptyShifts}</Empty></div>}
    </SwipeNav>
  );
}
