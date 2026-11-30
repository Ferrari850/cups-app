import Link from "next/link";
import { requireManager } from "@/lib/session";
import { missingTable } from "@/lib/pos";
import { DbUpdateNeeded } from "@/components/db-update";
import { Empty, PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import { dubaiDate, fmtDate } from "@/lib/format";
import { birthdayLabel, formatPhone, normalizePhone } from "@/lib/customers";
import DoubleToggle from "./double-toggle";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  phone: string;
  name: string | null;
  birth_month: number | null;
  birth_day: number | null;
  stamps: number;
  birthday_gift_until: string | null;
  visits: number;
  last_visit_at: string | null;
};

/** Stamp card customers: search by name or phone, birthdays this week, double stamps today. */
export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; birthdays?: string; deleted?: string }> }) {
  const { supabase, t, locale } = await requireManager();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const today = dubaiDate();

  let query = supabase
    .from("customers")
    .select("id, phone, name, birth_month, birth_day, stamps, birthday_gift_until, visits, last_visit_at")
    .order("last_visit_at", { ascending: false, nullsFirst: false })
    .limit(100);
  const digits = q.replace(/\D/g, "");
  if (q) {
    const phone = normalizePhone(q);
    if (phone) query = query.eq("phone", phone);
    else if (digits.length >= 3) query = query.like("phone", `%${digits}%`);
    else query = query.ilike("name", `%${q.replace(/[%_,()]/g, "")}%`);
  }
  // Birthdays in the next 7 days (by month and day).
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return { m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  });
  const [list, count, settings, bdays] = await Promise.all([
    query,
    supabase.from("customers").select("id", { count: "exact", head: true }),
    supabase.from("cafe_settings").select("*").maybeSingle(),
    supabase
      .from("customers")
      .select("id, phone, name, birth_month, birth_day, stamps, birthday_gift_until, visits, last_visit_at")
      .in("birth_month", [...new Set(week.map((w) => w.m))])
      .not("birth_day", "is", null),
  ]);
  if (missingTable(list.error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  const rows = (list.data ?? []) as Row[];
  const per = Number(settings.data?.stamps_per_reward ?? 9);
  const soon = ((bdays.data ?? []) as Row[])
    .filter((c) => week.some((w) => w.m === c.birth_month && w.d === c.birth_day))
    .sort((a, b) => week.findIndex((w) => w.m === a.birth_month && w.d === a.birth_day) - week.findIndex((w) => w.m === b.birth_month && w.d === b.birth_day));

  return (
    <>
      <PageHeader title={t.customers} back="/more" action={<Link href="/settings#stamps" className="btn-secondary btn-sm">{t.stampSettings}</Link>} />
      {sp.deleted && <p className="card mb-3 text-green-700">✓ {t.customerDeleted}</p>}
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <div className="card">
          <div className="num text-3xl font-extrabold">{count.count ?? 0}</div>
          <div className="muted text-sm">{t.customersOnCard.replace("{n}", String(per))}</div>
        </div>
        <DoubleToggle on={settings.data?.double_stamps_on === today} label={t.doubleToday} hint={t.doubleTodayHint} />
      </div>

      {soon.length > 0 && (
        <section className="card mb-3">
          <h2 className="eyebrow mb-2">🎂 {t.birthdaysThisWeek}</h2>
          <ul className="space-y-1 text-sm">
            {soon.map((c) => (
              <li key={c.id}>
                <Link href={`/customers/${c.id}`} className="flex justify-between gap-2">
                  <span className="font-semibold">{c.name ?? formatPhone(c.phone)}</span>
                  <span className="muted">{birthdayLabel(c.birth_month, c.birth_day, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form className="mb-3 flex gap-2">
        <input name="q" defaultValue={q} placeholder={t.customerSearch} className="input" />
        <button className="btn-secondary shrink-0">
          <Icon name="search" className="h-4 w-4" /> {t.search}
        </button>
      </form>

      {rows.length === 0 ? (
        <Empty title={q ? t.customerNoMatch : t.customersEmpty} icon="cup">
          {q ? null : t.customersEmptyHint}
        </Empty>
      ) : (
        <ul className="card divide-y divide-bean-100 px-3 py-1">
          {rows.map((c) => (
            <li key={c.id}>
              <Link href={`/customers/${c.id}`} className="flex items-center gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">
                    {c.name ?? <span className="muted">{t.noName}</span>}
                    {c.birthday_gift_until && c.birthday_gift_until >= today && <span className="ms-1">🎂</span>}
                  </div>
                  <div className="num text-xs text-bean-500" dir="ltr">{formatPhone(c.phone)}</div>
                </div>
                <div className="shrink-0 text-end text-xs text-bean-600">
                  <div className="num font-bold text-accent-ink">
                    ☕ {c.stamps % per}/{per}
                    {c.stamps >= per && <span className="ms-1 text-green-700">+{Math.floor(c.stamps / per)} 🎁</span>}
                  </div>
                  <div>
                    {t.stampVisits.replace("{n}", String(c.visits))}
                    {c.last_visit_at && <> · {fmtDate(c.last_visit_at, locale, { day: "numeric", month: "short" })}</>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
