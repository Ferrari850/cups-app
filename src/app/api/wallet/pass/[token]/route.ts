import { NextResponse } from "next/server";
import { siteUrl } from "@/lib/messaging";
import { appleReady, walletConfig } from "@/lib/wallet/config";
import { cardByToken } from "@/lib/wallet/card";
import { buildPass } from "@/lib/wallet/apple";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** "Add to Apple Wallet": the customer's card as a .pkpass file (from their private link). */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const cfg = await walletConfig();
  if (!appleReady(cfg)) return NextResponse.json({ error: "not_set_up" }, { status: 404 });
  const base = await siteUrl();
  const card = await cardByToken(token, base);
  if (!card) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const file = await buildPass(card, cfg, `${base}/api/wallet/apple`);
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.apple.pkpass",
      "Content-Disposition": 'attachment; filename="stamp-card.pkpass"',
      "Cache-Control": "no-store",
      "Last-Modified": new Date(card.changedAt).toUTCString(),
    },
  });
}
