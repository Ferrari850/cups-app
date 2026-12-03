import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { validSignature, ziinaReady } from "@/lib/ziina";
import { confirmPayment, type UnpaidRow } from "@/app/t/payment";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Ziina says a payment changed ("payment_intent.status.updated"). The message is only a hint:
 * the payment is looked up with Ziina again before anything is made (payment.ts). With
 * ZIINA_WEBHOOK_SECRET set, unsigned messages are refused.
 */
export async function POST(req: NextRequest) {
  if (!ziinaReady()) return NextResponse.json({ ok: false }, { status: 503 });
  const body = await req.text();
  const secret = process.env.ZIINA_WEBHOOK_SECRET?.trim();
  if (secret && !validSignature(body, req.headers.get("x-hmac-signature"), secret)) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  let id: unknown;
  try {
    const msg = JSON.parse(body) as { event?: string; data?: { id?: unknown } };
    if (msg.event !== "payment_intent.status.updated") return NextResponse.json({ ok: true, ignored: msg.event ?? null });
    id = msg.data?.id;
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });

  const db = createServiceClient();
  const { data: row } = await db.from("table_orders").select("id, payment_ref, total, status").eq("payment_ref", id).maybeSingle();
  if (!row) return NextResponse.json({ ok: true, unknown: true }); // not a table order (e.g. a payment link)
  const result = await confirmPayment(db, row as UnpaidRow);
  return NextResponse.json({ ok: true, result });
}
