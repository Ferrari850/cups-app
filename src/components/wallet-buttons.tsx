import { headers } from "next/headers";
import type { Dict } from "@/lib/i18n";
import { appleReady, googleReady, walletConfig } from "@/lib/wallet/config";

/** "Add to Apple Wallet" / "Add to Google Wallet" on the customer's page (the phone's own wallet first). */
export default async function WalletButtons({ token, t, locale }: { token: string; t: Dict; locale: "en" | "ar" }) {
  const cfg = await walletConfig();
  const ua = (await headers()).get("user-agent") ?? "";
  const iphone = /iPhone|iPad|iPod|Macintosh/.test(ua);
  const android = /Android/.test(ua);
  const apple = appleReady(cfg) && !android;
  const google = googleReady(cfg) && !iphone;
  if (!apple && !google) return null;
  const btn = "flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-sm font-semibold text-white";
  return (
    <div className="space-y-2">
      {apple && (
        // Apple's official badge, in the page's language.
        <a href={`/api/wallet/pass/${token}`} className="mx-auto block w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/wallet/add-to-apple-wallet-${locale}.png`} alt={t.addAppleWallet} className="h-12 w-auto" />
        </a>
      )}
      {google && (
        <a href={`/api/wallet/google/${token}`} className={btn}>
          <span aria-hidden className="font-bold">G</span> {t.addGoogleWallet}
        </a>
      )}
      <p className="muted text-center text-xs">{t.walletWhy}</p>
    </div>
  );
}
