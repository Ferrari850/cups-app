import Link from "next/link";
import { getSession } from "@/lib/session";
import { Icon } from "@/components/icons";
import { ThemeButton } from "@/components/theme";
import LangToggle from "@/components/lang-toggle";
import Clock from "@/components/clock";
import PosTabs from "./pos-tabs";
import PrintStation from "@/components/print-station";
import OfflineOrders from "@/components/offline-orders";
import { offlineLabels } from "@/components/offline-labels";

/** Full-width layout for the counter tablets: till, bar display and receipts. */
export default async function PosLayout({ children }: { children: React.ReactNode }) {
  const { t, locale, isManager } = await getSession();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-bean-200 bg-page/95 pt-[env(safe-area-inset-top)] fine:bg-page/85 fine:backdrop-blur-xl print:hidden">
        <div className="flex min-h-14 items-center justify-between gap-2 ps-[max(0.75rem,env(safe-area-inset-left))] pe-[max(0.75rem,env(safe-area-inset-right))] py-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link href="/" className="icon-btn shrink-0" aria-label={t.home} data-tip={t.home}>
              <Icon name="home" className="h-5 w-5" />
            </Link>
            <PosTabs labels={{ pos: t.till, bar: t.barDisplay, kitchen: t.kitchenDisplay, orders: t.orders, drawer: t.drawer }} />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <OfflineOrders t={offlineLabels(t)} locale={locale} isManager={isManager} />
            <PrintStation label={t.printStationOn} />
            <Clock className="me-1 hidden text-base font-semibold text-bean-900 tabular-nums sm:inline" />
            <LangToggle locale={locale} label={locale === "ar" ? "EN" : "ع"} className="icon-btn hidden text-sm font-bold sm:inline-flex" />
            <span className="hidden sm:inline-flex"><ThemeButton label={t.switchTheme} /></span>
          </div>
        </div>
      </header>
      <main className="@container flex-1 ps-[max(0.75rem,env(safe-area-inset-left))] pe-[max(0.75rem,env(safe-area-inset-right))] pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{children}</main>
    </div>
  );
}
