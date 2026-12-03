import Link from "next/link";
import { getAuth, getSession } from "@/lib/session";
import { navGroups, phoneTabs, quickActions } from "@/lib/nav";
import { cookies } from "next/headers";
import BottomNav, { type NavItem } from "@/components/bottom-nav";
import { AppSidebar, Breadcrumbs, PaletteButton, PhoneTopNav } from "@/components/nav-menu";
import CommandPalette from "@/components/command-palette";
import OfflineBanner from "@/components/offline-banner";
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

  // Phones: at most five tabs (see phoneTabs); everything else is under More.
  const items: NavItem[] = phoneTabs(t, isManager);
  const compact = (await cookies()).get("nav")?.value === "compact";
  const groups = navGroups(t, isManager);

  return (
    <div className="md:flex">
      {/* Tablets and computers: icon rail (tablet portrait) or full side menu (landscape, laptop, desktop). */}
      <AppSidebar
        groups={groups}
        home={t.home}
        logo={{ name: t.appName }}
        profile={{ name: profile.full_name, role: t[`role_${profile.role}`], more: t.more }}
        labels={{ find: t.navFind, noMatch: t.navNoMatch, main: t.navMain, show: t.navShow, hide: t.navHide, goTo: t.navGoTo, keys: t.navKeys, compact: t.navCompact, expand: t.navExpand }}
        initialCompact={compact}
      />
      <div className="min-w-0 flex-1 pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-10">
        <header className="sticky top-0 z-(--z-sticky) glass-bar border-b border-(--card-edge) pt-[env(safe-area-inset-top)]">
          <PageWidth className="flex h-14 items-center justify-between gap-3 px-safe">
            <PhoneTopNav groups={groups} tabs={items.map((i) => i.href)} logo={t.appName} labels={{ back: t.navBack, more: t.more, home: t.home }} />
            <Breadcrumbs groups={groups} home={t.home} label={t.navBreadcrumb} />
            <div className="flex shrink-0 items-center gap-1">
              <OfflineOrders t={offlineLabels(t)} locale={locale} isManager={isManager} />
              <PrintStation label={t.printStationOn} />
              <Clock className="me-2 hidden text-sm font-medium text-bean-700 tabular-nums md:inline" />
              <span className="lg:hidden"><PaletteButton label={t.navGoTo} keys={t.navKeys} compact /></span>
              <ThemeButton label={t.switchTheme} />
              <Link href="/notifications" className="icon-btn relative" aria-label={t.notifications} data-tip={t.notifications}>
                <Icon name="bell" />
                {!!unread && (
                  <span className="absolute end-1 top-1 count-dot">
                    {unread}
                  </span>
                )}
              </Link>
            </div>
          </PageWidth>
        </header>
        <OfflineBanner label={t.offlineBanner} back={t.backOnline} />
        <main className="@container" data-topnav>
          <PageWidth className="px-safe pt-4 pb-6 md:pt-6">{children}</PageWidth>
        </main>
      </div>
      <BottomNav items={items} />
      <CommandPalette
        groups={groups}
        home={t.home}
        actions={quickActions(t, isManager)}
        locale={locale}
        labels={{
          goTo: t.navGoTo,
          placeholder: isManager ? t.searchPlaceholder : t.searchPlaceholderStaff,
          pages: t.searchPages,
          actions: t.searchActions,
          recent: t.searchRecent,
          visited: t.searchVisited,
          loading: t.searchLoading,
          none: t.searchNone,
          noneHint: t.searchNoneHint,
          start: t.searchStart,
          clear: t.clear,
          cancel: t.searchCancel,
          keysMove: t.searchKeysMove,
          keysOpen: t.searchKeysOpen,
          keysClose: t.searchKeysClose,
          kinds: {
            orders: t.searchOrders,
            customers: t.searchCustomers,
            staff: t.searchStaff,
            products: t.searchProducts,
            ingredients: t.searchIngredients,
            invoices: t.searchInvoices,
            events: t.searchEvents,
          },
        }}
      />
    </div>
  );
}
