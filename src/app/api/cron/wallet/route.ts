import { NextResponse, type NextRequest } from "next/server";
import { siteUrl } from "@/lib/messaging";
import { syncWallets } from "@/lib/wallet/sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Every minute (vercel.json): sends changed stamp cards to Apple and Google Wallet. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (secret ? auth !== `Bearer ${secret}` : !req.headers.get("user-agent")?.startsWith("vercel-cron/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await syncWallets(await siteUrl()));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
