import Link from "next/link";
import { getAuth, getSession } from "@/lib/session";
import { navGroups } from "@/lib/nav";
import BottomNav, { type NavItem } from "@/components/bottom-nav";
import { SideMenu } from "@/components/nav-menu";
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

  const logo = (
    <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-bean-900">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" className="h-9 w-9 rounded-xl bg-surface p-1 shadow-card" />
      {t.appName}
    </Link>
  );

  return (
    <div className="md:flex">
      {/* Tablets and computers: side menu with every page in groups. */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-e border-bean-100 bg-surface/60 pt-[env(safe-area-inset-top)] md:flex lg:w-64">
        <div className="px-5 pt-4 pb-4">{logo}</div>
        <SideMenu
          home={{ label: t.home }}
          groups={groups}
          labels={{ find: t.navFind, noMatch: t.navNoMatch, main: t.navMain }}
        />
        {/* Language, theme and sign out live on the More page. */}
        <Link href="/more" className="m-3 mt-0 flex items-center gap-3 rounded-2xl bg-surface p-2.5 shadow-card transition hover:shadow-float">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-white">
            {profile.full_name.trim().charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-bean-900">{profile.full_name}</span>
            <span className="block truncate text-xs text-bean-600">{t[`role_${profile.role}`]} · {t.more}</span>
          </span>
          <Icon name="menu" className="h-4 w-4 shrink-0 text-bean-500" />
        </Link>
      </aside>
      <div className="min-w-0 flex-1 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-10">
        <header className="sticky top-0 z-20 bg-page/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
          <PageWidth className="flex items-center justify-between gap-3 px-safe py-3 md:justify-end">
            <div className="md:hidden">{logo}</div>
            <div className="flex items-center gap-2">
              <OfflineOrders t={offlineLabels(t)} locale={locale} isManager={isManager} />
              <PrintStation label={t.printStationOn} />
              <Clock className="me-2 hidden text-3xl font-extrabold tracking-tight text-bean-900 md:inline" />
              <ThemeButton label={t.switchTheme} />
              <Link href="/notifications" className="icon-btn relative" aria-label={t.notifications}>
                <Icon name="bell" className="h-5 w-5" />
                {!!unread && (
                  <span className="absolute -end-1 -top-1 min-w-5 rounded-full bg-amber-700 px-1 text-center text-[11px] leading-5 font-bold text-white ring-2 ring-page">
                    {unread}
                  </span>
                )}
              </Link>
            </div>
          </PageWidth>
        </header>
        <main className="@container">
          <PageWidth className="px-safe py-3">{children}</PageWidth>
        </main>
      </div>
      <BottomNav items={items} />
    </div>
  );
}
