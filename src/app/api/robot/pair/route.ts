import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { hashToken, newToken } from "@/lib/robot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The Cups Robot app pairs a tablet with the 6-digit code from More > Delivery robot. The code
 * works once, for 15 minutes; the tablet gets a token of its own (only its hash is kept here).
 */
export async function POST(req: NextRequest) {
  let code = "";
  let version = "";
  try {
    const body = (await req.json()) as { code?: unknown; version?: unknown };
    code = String(body.code ?? "").replace(/\D/g, "");
    version = String(body.version ?? "").slice(0, 20);
  } catch {
    return NextResponse.json({ error: "bad_body" }, { status: 400 });
  }
  if (code.length !== 6) return NextResponse.json({ error: "bad_code" }, { status: 400 });
  const db = createServiceClient();
  const { data: dev } = await db
    .from("robot_devices")
    .select("id, name, pair_expires")
    .eq("pair_code", code)
    .is("token_hash", null)
    .maybeSingle();
  if (!dev || !dev.pair_expires || new Date(dev.pair_expires).getTime() < Date.now()) {
    return NextResponse.json({ error: "bad_code" }, { status: 404 });
  }
  const token = newToken();
  const { error } = await db
    .from("robot_devices")
    .update({ token_hash: hashToken(token), pair_code: null, pair_expires: null, paired_at: new Date().toISOString(), last_seen_at: new Date().toISOString(), app_version: version || null })
    .eq("id", dev.id)
    .is("token_hash", null);
  if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  return NextResponse.json({ token, name: dev.name });
}
