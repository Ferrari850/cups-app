import "server-only";
import { createServiceClient } from "../supabase/server";
import { appleReady, googleReady, walletConfig } from "./config";
import { cardsById, cardText, type WalletCard } from "./card";
import { pushApple } from "./apple";
import { updateGoogle } from "./google";

type Last = { free?: number; message?: string | null; gift?: string | null };

/** The one line Google shows on the lock screen for this change (Apple does this itself, from changeMessage). */
function googleNotice(card: WalletCard, last: Last | null) {
  if (!last) return undefined;
  const tx = cardText(card.locale);
  if (card.message && card.message !== last.message) return card.message;
  if (card.giftUntil && card.giftUntil !== last.gift) return tx.giftChanged.replace("%@", tx.giftValue(card.giftUntil));
  if (card.freeDrinks > (last.free ?? 0)) return tx.freeChanged.replace("%@", String(card.freeDrinks));
  return undefined;
}

/**
 * Sends changed cards to the phones holding them. Run every minute by /api/cron/wallet and right
 * after a sale. Safe to run twice at once: a card sent twice just updates twice.
 */
export async function syncWallets(base: string, onlyIds?: string[]) {
  const cfg = await walletConfig();
  const apple = appleReady(cfg);
  const google = googleReady(cfg);
  if (!apple && !google) return { cards: 0 };
  const db = createServiceClient();

  // Customers whose card changed since it was last sent, and who have it in a wallet.
  let ids = onlyIds;
  if (!ids) {
    const { data, error } = await db.rpc("wallet_due", { p_limit: 200 });
    if (error) throw new Error(error.message);
    ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
  }
  if (!ids.length) return { cards: 0 };
  const { data, error } = await db
    .from("customers")
    .select("id, wallet_changed_at, wallet_pushed_at, google_wallet_at, wallet_last, wallet_registrations(push_token)")
    .in("id", ids);
  if (error) throw new Error(error.message);
  type Row = {
    id: string;
    wallet_changed_at: string;
    wallet_pushed_at: string | null;
    google_wallet_at: string | null;
    wallet_last: Last | null;
    wallet_registrations: { push_token: string }[];
  };
  const due = ((data ?? []) as Row[]).filter(
    (r) =>
      (!r.wallet_pushed_at || r.wallet_changed_at > r.wallet_pushed_at) &&
      ((apple && r.wallet_registrations.length > 0) || (google && !!r.google_wallet_at)),
  );
  if (!due.length) return { cards: 0 };

  const cards = new Map((await cardsById(due.map((r) => r.id), base)).map((c) => [c.id, c]));
  let sent = 0;
  for (const r of due) {
    const card = cards.get(r.id);
    if (!card) continue;
    try {
      if (apple && r.wallet_registrations.length) {
        const res = await pushApple([...new Set(r.wallet_registrations.map((x) => x.push_token))], cfg);
        if (res.failed) console.error("wallet sync: Apple push failed", r.id, res);
        if (res.gone.length) await db.from("wallet_registrations").delete().eq("customer_id", r.id).in("push_token", res.gone);
      }
      if (google && r.google_wallet_at) await updateGoogle(card, cfg, base, googleNotice(card, r.wallet_last));
      await db
        .from("customers")
        .update({
          wallet_pushed_at: card.changedAt,
          wallet_last: { free: card.freeDrinks, message: card.message, gift: card.giftUntil } satisfies Last,
        })
        .eq("id", r.id);
      sent++;
    } catch (e) {
      console.error("wallet sync", r.id, e);
    }
  }
  return { cards: sent };
}

/** A message on every card in a wallet: makes each of those cards "changed" so the job sends it. */
export async function touchAllWalletCards() {
  const db = createServiceClient();
  const now = new Date().toISOString();
  const { data: reg } = await db.from("wallet_registrations").select("customer_id");
  const ids = [...new Set((reg ?? []).map((r) => r.customer_id as string))];
  if (ids.length) await db.from("customers").update({ wallet_changed_at: now }).in("id", ids);
  await db.from("customers").update({ wallet_changed_at: now }).not("google_wallet_at", "is", null);
}
