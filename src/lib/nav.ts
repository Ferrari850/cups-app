import type { IconName } from "@/components/icons";
import { dictionaries, type Dict } from "./i18n";

export type NavLink = { href: string; label: string; icon: IconName; keywords: string };
export type NavGroup = { id: string; label: string; folded?: boolean; links: NavLink[] };

type Key = keyof Dict;
type Entry = { href: string; key: Key; icon: IconName; staff: boolean; extra?: string };

/**
 * Every page in the app, grouped by the work it belongs to and ordered by how often it is used:
 * the counter first (what staff use all day), then customers, the team, stock and costs, money,
 * and finally the setup pages that are changed once in a while. Used by the side menu on tablets
 * and computers, the More page on phones, the page finder (Ctrl K) and the breadcrumbs.
 * Staff see only the pages marked staff: true; the server checks the same rule on every page.
 */
const GROUPS: { id: string; key: Key; folded?: boolean; entries: Entry[] }[] = [
  {
    id: "daily",
    key: "navGroupDaily",
    entries: [
      { href: "/pos", key: "till", icon: "cart", staff: true, extra: "till cashier sell" },
      { href: "/orders", key: "orders", icon: "clipboard", staff: true, extra: "refund receipt" },
      { href: "/bar", key: "barDisplay", icon: "cup", staff: true },
      { href: "/kitchen", key: "kitchenDisplay", icon: "flame", staff: true },
      { href: "/drawer", key: "drawer", icon: "cash", staff: true, extra: "cash" },
      { href: "/closing", key: "closing", icon: "chart", staff: true, extra: "closing income sales today total talabat cash card" },
    ],
  },
  {
    id: "customers",
    key: "navGroupCustomers",
    entries: [
      { href: "/customers", key: "customers", icon: "heart", staff: false, extra: "stamp card loyalty birthday" },
      { href: "/tables", key: "tablesNav", icon: "qr", staff: false, extra: "qr code table order dine in self order menu" },
      { href: "/draw", key: "prizeDraw", icon: "gift", staff: false },
    ],
  },
  {
    id: "team",
    key: "navGroupTeam",
    entries: [
      { href: "/schedule", key: "schedule", icon: "calendar", staff: true, extra: "shift rota" },
      { href: "/swaps", key: "swaps", icon: "swap", staff: true },
      { href: "/events", key: "events", icon: "star", staff: true },
      { href: "/team", key: "team", icon: "users", staff: false, extra: "staff employee password" },
    ],
  },
  {
    id: "stock",
    key: "navGroupStock",
    entries: [
      { href: "/invoices", key: "invoices", icon: "receipt", staff: false, extra: "supplier photo" },
      { href: "/items", key: "items", icon: "leaf", staff: false },
      { href: "/stock", key: "stock", icon: "box", staff: false, extra: "count waste inventory" },
      { href: "/menu", key: "menu", icon: "calculator", staff: false, extra: "recipe cost" },
      { href: "/alerts", key: "alerts", icon: "alert", staff: false },
    ],
  },
  {
    id: "money",
    key: "navGroupMoney",
    entries: [
      { href: "/reports", key: "reports", icon: "chart", staff: false, extra: "sales" },
      { href: "/finance", key: "finance", icon: "bank", staff: false, extra: "vat tax expenses" },
    ],
  },
  {
    id: "setup",
    key: "navGroupSetup",
    folded: true,
    entries: [
      { href: "/prices", key: "priceList", icon: "tag", staff: false, extra: "talabat" },
      { href: "/channels", key: "channels", icon: "store", staff: false, extra: "talabat delivery" },
      { href: "/robot", key: "robot", icon: "monitor", staff: false, extra: "talabat beanz falik delivery tablet robot automatic android" },
      { href: "/addons", key: "addons", icon: "plusCircle", staff: false, extra: "milk extra" },
      { href: "/stations", key: "stations", icon: "monitor", staff: false },
      { href: "/settings", key: "posSettings", icon: "printer", staff: false, extra: "trn pin receipt" },
      { href: "/design", key: "designSystem", icon: "palette", staff: false, extra: "colors tokens components style" },
    ],
  },
  {
    id: "account",
    key: "navGroupAccount",
    folded: true,
    entries: [
      { href: "/notifications", key: "notifications", icon: "bell", staff: true },
      { href: "/profile", key: "profile", icon: "user", staff: true, extra: "password" },
    ],
  },
];

/** Bottom tab bar on phones: at most five, the same first ones for everyone, More always last. */
export function phoneTabs(t: Dict, isManager: boolean): { href: string; label: string; icon: IconName }[] {
  return [
    { href: "/", label: t.home, icon: "home" },
    { href: "/schedule", label: t.schedule, icon: "calendar" },
    { href: "/pos", label: t.till, icon: "cart" },
    isManager ? { href: "/invoices", label: t.invoices, icon: "receipt" } : { href: "/orders", label: t.orders, icon: "clipboard" },
    { href: "/more", label: t.more, icon: "menu" },
  ];
}

/** The menu for this person, labelled in their language. Search also matches the other language. */
export function navGroups(t: Dict, isManager: boolean): NavGroup[] {
  return GROUPS.map((g) => ({
    id: g.id,
    label: t[g.key] as string,
    folded: g.folded,
    links: g.entries
      .filter((e) => isManager || e.staff)
      .map((e) => ({
        href: e.href,
        label: t[e.key] as string,
        icon: e.icon,
        keywords: [dictionaries.en[e.key], dictionaries.ar[e.key], t[g.key], e.extra ?? ""].join(" ").toLowerCase(),
      })),
  })).filter((g) => g.links.length > 0);
}

export type QuickAction = { id: string; label: string; icon: IconName; keywords: string; href?: string; run?: "theme" | "lang" | "signout" };

/** Shortcuts in the page finder. Each one only for the people allowed to use it. */
export function quickActions(t: Dict, isManager: boolean): QuickAction[] {
  const all: (QuickAction & { staff: boolean })[] = [
    { id: "sale", label: t.qaNewSale, icon: "cart", href: "/pos", staff: true, keywords: "new sale order pos till" },
    { id: "invoice", label: t.newInvoice, icon: "camera", href: "/invoices/new", staff: false, keywords: "add invoice photo scan supplier" },
    { id: "event", label: t.newEvent, icon: "star", href: "/events/new", staff: false, keywords: "new event booking" },
    { id: "today", label: t.qaSalesToday, icon: "chart", href: "/reports?range=today", staff: false, keywords: "sales today report" },
    { id: "month", label: t.qaSalesMonth, icon: "chart", href: "/reports?range=month", staff: false, keywords: "sales month report" },
    { id: "theme", label: t.switchTheme, icon: "moon", run: "theme", staff: true, keywords: "dark light theme mode" },
    { id: "lang", label: t.switchLang, icon: "globe", run: "lang", staff: true, keywords: "language arabic english عربي" },
    { id: "signout", label: t.signOut, icon: "logout", run: "signout", staff: true, keywords: "sign out log out logout" },
  ];
  return all
    .filter((a) => isManager || a.staff)
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    .map(({ staff, ...a }) => ({ ...a, keywords: `${a.label} ${a.keywords}`.toLowerCase() }));
}
