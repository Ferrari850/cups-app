import Link from "next/link";
import { requireManager } from "@/lib/session";
import { missingTable } from "@/lib/pos";
import { DbUpdateNeeded } from "@/components/db-update";
import { DataTable, Empty, PageHeader } from "@/components/ui";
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

  const stamps = (c: Row) => (
    <span className="num font-semibold text-accent-ink">
      {c.stamps % per}/{per}
      {c.stamps >= per && <span className="ms-1 text-success-ink">+{Math.floor(c.stamps / per)} {t.freeDrink}</span>}
    </span>
  );
  const name = (c: Row) => (
    <>
      {c.name ?? <span className="text-bean-500">{t.noName}</span>}
      {c.birthday_gift_until && c.birthday_gift_until >= today && <span className="ms-1">🎂</span>}
    </>
  );

  return (
    <>
      <PageHeader
        title={t.customers}
        back="/more"
        subtitle={<><span className="num">{count.count ?? 0}</span> {t.customersOnCard.replace("{n}", String(per))}</>}
        action={<Link href="/settings#stamps" className="btn-secondary btn-sm">{t.stampSettings}</Link>}
      />
      {sp.deleted && <p className="notice-success mb-3">✓ {t.customerDeleted}</p>}

      {/* Wide: the list is the main column, today's switches and birthdays sit beside it. */}
      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
        <aside className="stack @4xl:sticky @4xl:top-20 @4xl:order-last">
          <DoubleToggle on={settings.data?.double_stamps_on === today} label={t.doubleToday} hint={t.doubleTodayHint} />
          {soon.length > 0 && (
            <section className="card">
              <h2 className="eyebrow mb-2">{t.birthdaysThisWeek}</h2>
              <ul className="divide-y divide-line-soft text-sm">
                {soon.map((c) => (
                  <li key={c.id}>
                    <Link href={`/customers/${c.id}`} className="flex justify-between gap-2 py-2 hover:text-accent-ink">
                      <span className="font-medium">{c.name ?? formatPhone(c.phone)}</span>
                      <span className="text-bean-600">{birthdayLabel(c.birth_month, c.birth_day, locale)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>

        <div className="min-w-0">
          <form className="mb-3 flex gap-2">
            <input name="q" defaultValue={q} placeholder={t.customerSearch} className="input" type="search" />
            <button className="btn-secondary shrink-0">
              <Icon size="sm" name="search" /> <span className="hidden sm:inline">{t.search}</span>
            </button>
          </form>

          {rows.length === 0 ? (
            <Empty title={q ? t.customerNoMatch : t.customersEmpty} icon="cup">
              {q ? null : t.customersEmptyHint}
            </Empty>
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <th>{t.name}</th>
                  <th>{t.phone}</th>
                  <th>{t.colStamps}</th>
                  <th className="text-end">{t.colVisits}</th>
                  <th>{t.colLastVisit}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="relative">
                    <td data-cell="title" className="font-medium"><Link href={`/customers/${c.id}`} className="row-link">{name(c)}</Link></td>
                    <td data-cell="sub" className="num text-bean-700" dir="ltr">{formatPhone(c.phone)}</td>
                    <td data-cell="lead" className="text-xs @3xl:text-sm">{stamps(c)}</td>
                    <td data-cell="sub-end" className="num text-end text-xs @3xl:text-sm">
                      <span className="@3xl:hidden">
                        {t.stampVisits.replace("{n}", String(c.visits))}
                        {c.last_visit_at && <> · {fmtDate(c.last_visit_at, locale, { day: "numeric", month: "short" })}</>}
                      </span>
                      <span className="hidden @3xl:inline">{c.visits}</span>
                    </td>
                    <td data-cell="wide" className="num text-bean-600">{c.last_visit_at ? fmtDate(c.last_visit_at, locale, { day: "numeric", month: "short" }) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </div>
      </div>
    </>
  );
}
