"use server";

import { getSession } from "./session";
import { localName } from "./i18n";
import { fmtAED, fmtDate } from "./format";
import { normalizePhone } from "./customers";

export type SearchHit = { kind: SearchKind; id: string; title: string; sub?: string; href: string };
export type SearchKind = "orders" | "customers" | "staff" | "products" | "ingredients" | "invoices" | "events";

/**
 * Records for the page finder (Ctrl/⌘ K). Runs as the signed-in person with their own database
 * client, so the database's access rules apply to every row; on top of that, staff never query
 * the manager-only lists at all. A few results per kind, all kinds at once.
 */
export async function searchRecords(raw: string): Promise<SearchHit[]> {
  const q = raw.trim().slice(0, 60);
  if (q.length < 2) return [];
  const { supabase, isManager, locale } = await getSession();
  // Strip characters that mean something to the filter syntax.
  const safe = q.replace(/[%_,()*\\:."']/g, " ").trim();
  if (!safe) return [];
  const like = `%${safe}%`;
  const digits = q.replace(/\D/g, "");
  const ticket = /^#?\d{1,5}$/.test(q) ? Number(q.replace("#", "")) : null;
  const LIMIT = 5;

  const jobs: PromiseLike<SearchHit[]>[] = [];

  // Orders: anyone can search the orders they are allowed to see (staff: today and yesterday).
  jobs.push(
    (() => {
      let qy = supabase.from("orders").select("id, ticket_no, total, created_at, customer_name, car_plate").order("created_at", { ascending: false }).limit(LIMIT);
      qy = ticket != null ? qy.eq("ticket_no", ticket) : qy.or(`customer_name.ilike.${like},car_plate.ilike.${like},external_ref.ilike.${like}`);
      return qy.then(({ data }) =>
        (data ?? []).map((o) => ({
          kind: "orders" as const,
          id: o.id,
          title: `#${o.ticket_no}${o.customer_name ? ` · ${o.customer_name}` : o.car_plate ? ` · ${o.car_plate}` : ""}`,
          sub: `${fmtDate(o.created_at, locale)} · ${fmtAED(o.total, locale)}`,
          href: `/orders/${o.id}`,
        })),
      );
    })(),
  );

  // Team members: names are visible to everyone in the app; phone numbers and the team page are for managers.
  jobs.push(
    supabase
      .from("profiles")
      .select("id, full_name, role, position")
      .eq("active", true)
      .ilike("full_name", like)
      .limit(LIMIT)
      .then(({ data }) =>
        (data ?? []).map((p) => ({
          kind: "staff" as const,
          id: p.id,
          title: p.full_name,
          sub: p.position ?? undefined,
          href: isManager ? `/team#m-${p.id}` : "/schedule",
        })),
      ),
  );

  // Events are visible to everyone.
  jobs.push(
    supabase
      .from("events")
      .select("id, title, starts_at, location")
      .ilike("title", like)
      .order("starts_at", { ascending: false })
      .limit(LIMIT)
      .then(({ data }) =>
        (data ?? []).map((e) => ({
          kind: "events" as const,
          id: e.id,
          title: e.title,
          sub: [fmtDate(e.starts_at, locale, { year: "numeric" }), e.location].filter(Boolean).join(" · "),
          href: `/events/${e.id}`,
        })),
      ),
  );

  if (isManager) {
    const phone = digits.length >= 3 ? (normalizePhone(q) ?? digits) : null;
    jobs.push(
      supabase
        .from("customers")
        .select("id, name, phone, stamps")
        .or(phone ? `name.ilike.${like},phone.like.%${phone}%` : `name.ilike.${like}`)
        .limit(LIMIT)
        .then(({ data }) =>
          (data ?? []).map((c) => ({
            kind: "customers" as const,
            id: c.id,
            title: c.name ?? `+${String(c.phone).replace(/^\+/, "")}`,
            sub: c.name ? `+${String(c.phone).replace(/^\+/, "")}` : undefined,
            href: `/customers/${c.id}`,
          })),
        ),
    );
    jobs.push(
      supabase
        .from("menu_items")
        .select("id, name, name_ar, category, selling_price")
        .or(`name.ilike.${like},name_ar.ilike.${like},category.ilike.${like}`)
        .limit(LIMIT)
        .then(({ data }) =>
          (data ?? []).map((m) => ({
            kind: "products" as const,
            id: m.id,
            title: localName(m, locale),
            sub: [m.category, m.selling_price != null ? fmtAED(m.selling_price, locale) : null].filter(Boolean).join(" · "),
            href: `/menu/${m.id}`,
          })),
        ),
    );
    jobs.push(
      supabase
        .from("items")
        .select("id, name, name_ar, category")
        .or(`name.ilike.${like},name_ar.ilike.${like}`)
        .limit(LIMIT)
        .then(({ data }) =>
          (data ?? []).map((i) => ({ kind: "ingredients" as const, id: i.id, title: localName(i, locale), sub: i.category ?? undefined, href: `/items/${i.id}` })),
        ),
    );
    jobs.push(
      supabase
        .from("invoices")
        .select("id, supplier_name, invoice_number, invoice_date, total")
        .or(`supplier_name.ilike.${like},invoice_number.ilike.${like}`)
        .order("created_at", { ascending: false })
        .limit(LIMIT)
        .then(({ data }) =>
          (data ?? []).map((v) => ({
            kind: "invoices" as const,
            id: v.id,
            title: [v.supplier_name, v.invoice_number].filter(Boolean).join(" · ") || "—",
            sub: [v.invoice_date ? fmtDate(v.invoice_date, locale, { year: "numeric" }) : null, v.total != null ? fmtAED(v.total, locale) : null].filter(Boolean).join(" · "),
            href: `/invoices/${v.id}`,
          })),
        ),
    );
  }

  // One slow or failing list never blocks the others.
  const settled = await Promise.allSettled(jobs);
  return settled.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}
