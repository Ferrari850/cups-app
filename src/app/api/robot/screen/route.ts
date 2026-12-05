import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/error-report";
import { deviceFromRequest, ingestScreen, ROBOT_CHANNELS, type RobotChannel } from "@/lib/robot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * What a delivery app shows on the shop's tablet right now (its screen text, from the Cups Robot
 * app). Read, matched and placed, or left for a person in the POS (src/lib/robot.ts).
 */
export async function POST(req: NextRequest) {
  const db = createServiceClient();
  const dev = await deviceFromRequest(db, req);
  if (!dev) return NextResponse.json({ error: "not_paired" }, { status: 401 });
  let channel = "";
  let text = "";
  try {
    const body = (await req.json()) as { channel?: unknown; text?: unknown };
    channel = String(body.channel ?? "");
    text = String(body.text ?? "").slice(0, 20000);
  } catch {
    return NextResponse.json({ error: "bad_body" }, { status: 400 });
  }
  if (!ROBOT_CHANNELS.includes(channel as RobotChannel)) return NextResponse.json({ error: "bad_channel" }, { status: 400 });
  await db.from("robot_devices").update({ last_seen_at: new Date().toISOString() }).eq("id", dev.id);
  // Screens already read are only needed for a few days.
  if (Math.random() < 0.02) {
    await db.from("robot_snapshots").delete().lt("created_at", new Date(Date.now() - 3 * 86400_000).toISOString());
  }
  try {
    const r = await ingestScreen(db, dev, channel as RobotChannel, text);
    return NextResponse.json(r, { status: r.ok ? 200 : 500 });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await reportError({ source: "server", message: `Delivery robot: ${message}`, path: "/api/robot/screen" });
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
