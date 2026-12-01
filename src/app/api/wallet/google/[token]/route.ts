import { NextResponse } from "next/server";
import { siteUrl } from "@/lib/messaging";
import { createServiceClient } from "@/lib/supabase/server";
import { googleReady, walletConfig } from "@/lib/wallet/config";
import { cardByToken } from "@/lib/wallet/card";
import { saveUrl } from "@/lib/wallet/google";

export const dynamic = "force-dynamic";

/** "Add to Google Wallet": sends the customer to Google with their card. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const cfg = await walletConfig();
  if (!googleReady(cfg)) return NextResponse.json({ error: "not_set_up" }, { status: 404 });
  const base = await siteUrl();
  const card = await cardByToken(token, base);
  if (!card) return NextResponse.json({ error: "not_found" }, { status: 404 });
  // From now on, changes to this card are sent to Google (a card never saved is skipped there).
  await createServiceClient()
    .from("customers")
    .update({ google_wallet_at: new Date().toISOString(), wallet_last: { free: card.freeDrinks, message: card.message, gift: card.giftUntil } })
    .eq("id", card.id);
  return NextResponse.redirect(saveUrl(card, cfg, base), 303);
}
