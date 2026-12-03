import { NextResponse } from "next/server";
import { hereUrl, siteUrl } from "@/lib/messaging";
import { cardByToken } from "@/lib/wallet/card";
import { buildPass } from "@/lib/wallet/apple";
import { checkPass } from "@/lib/wallet/apple-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The latest version of a card, for an iPhone that holds it. */
export async function GET(req: Request, { params }: { params: Promise<{ passType: string; serial: string }> }) {
  const { passType, serial } = await params;
  const ok = await checkPass(req, passType, serial);
  if (!ok) return new NextResponse(null, { status: 401 });
  const base = await siteUrl();
  const card = await cardByToken(ok.token, base);
  if (!card) return new NextResponse(null, { status: 404 });
  const modified = new Date(card.changedAt);
  const since = req.headers.get("if-modified-since");
  // HTTP dates have whole seconds only.
  if (since && Math.floor(modified.getTime() / 1000) <= Math.floor(Date.parse(since) / 1000)) return new NextResponse(null, { status: 304 });
  // The pass keeps the update address it was made with: the device just called us on it.
  const file = await buildPass(card, ok.cfg, `${await hereUrl()}/api/wallet/apple`);
  return new NextResponse(new Uint8Array(file), {
    headers: { "Content-Type": "application/vnd.apple.pkpass", "Last-Modified": modified.toUTCString(), "Cache-Control": "no-store" },
  });
}
