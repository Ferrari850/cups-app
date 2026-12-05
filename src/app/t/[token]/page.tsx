import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "@/lib/session";
import { getDict } from "@/lib/i18n";
import LangToggle from "@/components/lang-toggle";
import { ziinaTest } from "@/lib/ziina";
import { forSpot, spotName } from "@/lib/spot-words";
import { cachedMenu, getTable, onlinePayment } from "../data";
import TableMenuApp from "./menu";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Menu", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The menu a customer opens by scanning the QR code on their table or at the drive-thru. No login. */
export default async function TablePage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, locale] = await Promise.all([params, getLocale()]);
  const got = await getTable(token);
  if (!got) notFound();
  const { table, settings, open } = got;
  const t = forSpot(getDict(locale), table.kind);
  const cafe = (locale === "ar" && settings?.name_ar) || settings?.name || "CUPS";
  const title = spotName(t, table.kind, table.label);
  const menu = open ? await cachedMenu(table.kind) : null;

  return (
    <main className="@container mx-auto min-h-dvh max-w-3xl ps-[max(1rem,var(--safe-start))] pe-[max(1rem,var(--safe-end))] pt-[max(1rem,env(safe-area-inset-top))] pb-32">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">{cafe}</div>
          <h1 className="h1 break-words">{title}</h1>
          {open && menu && <p className="mt-0.5 text-sm text-bean-600">{t.tmIntro}</p>}
        </div>
        <LangToggle locale={locale} label={t.switchLang} className="btn-secondary btn-sm shrink-0" />
      </header>
      {!open || !menu ? (
        <p className="notice-info">{t.tmClosed}</p>
      ) : (
        <TableMenuApp
          t={t}
          locale={locale}
          token={token}
          table={table.label}
          drive={table.kind === "drive_thru"}
          menu={menu}
          loyalty={settings?.loyalty_enabled !== false}
          perReward={Number(settings?.stamps_per_reward ?? 9)}
          online={onlinePayment(settings)}
          testPay={ziinaTest()}
        />
      )}
    </main>
  );
}
