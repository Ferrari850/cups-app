import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { ziinaReady } from "@/lib/ziina";
import { confirmRecent } from "@/app/t/payment";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Every two minutes (vercel.json), a backup for Ziina payments: a table order paid online whose
 * customer closed the page and whose webhook didn't arrive still goes to the bar and kitchen.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (secret ? auth !== `Bearer ${secret}` : !req.headers.get("user-agent")?.startsWith("vercel-cron/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!ziinaReady()) return NextResponse.json({ skipped: "no ZIINA_API_KEY" });
  try {
    return NextResponse.json(await confirmRecent(createServiceClient()));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
