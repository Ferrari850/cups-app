import Link from "next/link";
import { getAuth, getSession } from "@/lib/session";
import { navGroups } from "@/lib/nav";
import BottomNav, { type NavItem } from "@/components/bottom-nav";
import { AppSidebar, PaletteButton } from "@/components/nav-menu";
import PageWidth from "@/components/page-width";
import { Icon } from "@/components/icons";
import { ThemeButton } from "@/components/theme";
import Clock from "@/components/clock";
import PrintStation from "@/components/print-station";
import OfflineOrders from "@/components/offline-orders";
import { offlineLabels } from "@/components/offline-labels";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, userId } = await getAuth();
  // Load the profile and the unread count at the same time instead of one after the other.
  const [{ t, locale, isManager, profile }, { count: unread }] = await Promise.all([
    getSession(),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null),
  ]);

  // Everyone has the same first four buttons, so a manager helping at the counter sees what staff see.
  // Managers get their extras after them.
  const items: NavItem[] = [
    { href: "/", label: t.home, icon: "home" },
    { href: "/schedule", label: t.schedule, icon: "calendar" },
    { href: "/pos", label: t.till, icon: "cart" },
    { href: "/more", label: t.more, icon: "menu" },
    ...(isManager
      ? ([
          { href: "/invoices", label: t.invoices, icon: "receipt" },
          { href: "/menu", label: t.navCosts, icon: "calculator" },
        ] satisfies NavItem[])
      : []),
  ];
  const groups = navGroups(t, isManager);

  return (
    <div className="md:flex">
      {/* Tablets and computers: icon rail (tablet portrait) or full side menu (landscape, laptop, desktop). */}
      <AppSidebar
        groups={groups}
        home={t.home}
        logo={{ name: t.appName }}
        profile={{ name: profile.full_name, role: t[`role_${profile.role}`], more: t.more }}
        labels={{ find: t.navFind, noMatch: t.navNoMatch, main: t.navMain, show: t.navShow, hide: t.navHide, goTo: t.navGoTo, keys: t.navKeys }}
      />
      <div className="min-w-0 flex-1 pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-10">
        <header className="sticky top-0 z-20 border-b border-bean-200 bg-page/95 pt-[env(safe-area-inset-top)] fine:bg-page/85 fine:backdrop-blur-xl">
          <PageWidth className="flex h-14 items-center justify-between gap-3 px-safe">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight text-bean-900 md:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="" className="h-7 w-7 rounded-md" />
              {t.appName}
            </Link>
            <div className="hidden md:block" />
            <div className="flex items-center gap-1">
              <OfflineOrders t={offlineLabels(t)} locale={locale} isManager={isManager} />
              <PrintStation label={t.printStationOn} />
              <Clock className="me-2 hidden text-sm font-medium text-bean-700 tabular-nums md:inline" />
              <span className="lg:hidden"><PaletteButton label={t.navGoTo} keys={t.navKeys} compact /></span>
              <ThemeButton label={t.switchTheme} />
              <Link href="/notifications" className="icon-btn relative" aria-label={t.notifications} data-tip={t.notifications}>
                <Icon name="bell" className="h-5 w-5" />
                {!!unread && (
                  <span className="absolute end-1 top-1 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] leading-4 font-semibold text-white">
                    {unread}
                  </span>
                )}
              </Link>
            </div>
          </PageWidth>
        </header>
        <main className="@container">
          <PageWidth className="px-safe pt-4 pb-6 md:pt-6">{children}</PageWidth>
        </main>
      </div>
      <BottomNav items={items} />
    </div>
  );
}
