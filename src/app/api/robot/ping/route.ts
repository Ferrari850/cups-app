import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { deviceFromRequest } from "@/lib/robot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The tablet checks in every few minutes, so More > Delivery robot can show it is alive, and says
 * what is wrong on its side (access switched off, no internet earlier...).
 */
export async function POST(req: NextRequest) {
  const db = createServiceClient();
  const dev = await deviceFromRequest(db, req);
  if (!dev) return NextResponse.json({ error: "not_paired" }, { status: 401 });
  let body: { version?: unknown; problem?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    /* empty check-in */
  }
  await db
    .from("robot_devices")
    .update({
      last_seen_at: new Date().toISOString(),
      app_version: typeof body.version === "string" ? body.version.slice(0, 20) : undefined,
      last_error: typeof body.problem === "string" && body.problem ? body.problem.slice(0, 300) : null,
    })
    .eq("id", dev.id);
  return NextResponse.json({ ok: true, name: dev.name });
}
