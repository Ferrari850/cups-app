import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { customerLink, sendCustomerMessage, siteUrl } from "@/lib/messaging";

export const dynamic = "force-dynamic";

/**
 * Daily at 9:00 Dubai (vercel.json cron). Customers whose birthday is today get one free drink for
 * the week (shown at the POS), one message if they said yes to it, and the managers get a note so
 * the team can wish them well. Safe to run more than once a day: the gift is given once a year.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (secret ? auth !== `Bearer ${secret}` : !req.headers.get("user-agent")?.startsWith("vercel-cron/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = createServiceClient();
  const { data, error } = await db.rpc("birthday_gifts_due");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const due = (data ?? []) as { id: string; phone: string; name: string | null; locale: string; link_token: string; birthday_messages: boolean; gift_until: string }[];
  if (!due.length) return NextResponse.json({ birthdays: 0 });

  const { data: s } = await db.from("cafe_settings").select("name").maybeSingle();
  const base = await siteUrl();
  let sent = 0;
  for (const c of due) {
    if (!c.birthday_messages) continue;
    const r = await sendCustomerMessage(c.id, {
      to: c.phone,
      kind: "birthday",
      name: c.name,
      link: customerLink(base, c.link_token),
      locale: c.locale === "ar" ? "ar" : "en",
      cafe: s?.name ?? "CUPS",
    });
    if (r.status === "sent") sent++;
  }
  const names = due.map((c) => c.name || `•••${c.phone.slice(-3)}`).join(", ");
  await db.rpc("notify_managers", {
    p_kind: "birthday",
    p_title: "birthdays_today", // shown as n_birthdays_today in the reader's language
    p_body: names,
    p_link: "/customers?birthdays=1",
  });
  return NextResponse.json({ birthdays: due.length, messages: sent });
}
