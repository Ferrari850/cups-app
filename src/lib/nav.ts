import type { IconName } from "@/components/icons";
import { dictionaries, type Dict } from "./i18n";

export type NavLink = { href: string; label: string; icon: IconName; keywords: string };
export type NavGroup = { id: string; label: string; links: NavLink[] };

type Key = keyof Dict;
type Entry = { href: string; key: Key; icon: IconName; staff: boolean; extra?: string };

/**
 * Every page in the app, grouped the way a manager thinks about the cafe. Each page has its own
 * icon. Used by the More page on phones and the side menu on tablets and computers.
 * Staff see only the pages marked staff: true.
 */
const GROUPS: { id: string; key: Key; entries: Entry[] }[] = [
  {
    id: "selling",
    key: "navGroupSelling",
    entries: [
      { href: "/pos", key: "till", icon: "cart", staff: true, extra: "till cashier sell" },
      { href: "/orders", key: "orders", icon: "clipboard", staff: true, extra: "refund receipt" },
      { href: "/bar", key: "barDisplay", icon: "cup", staff: true },
      { href: "/kitchen", key: "kitchenDisplay", icon: "flame", staff: true },
      { href: "/prices", key: "priceList", icon: "tag", staff: false, extra: "talabat" },
      { href: "/channels", key: "channels", icon: "store", staff: false, extra: "talabat delivery" },
      { href: "/addons", key: "addons", icon: "plusCircle", staff: false, extra: "milk extra" },
      { href: "/customers", key: "customers", icon: "heart", staff: false, extra: "stamp card loyalty birthday" },
      { href: "/draw", key: "prizeDraw", icon: "gift", staff: false },
    ],
  },
  {
    id: "stock",
    key: "navGroupStock",
    entries: [
      { href: "/invoices", key: "invoices", icon: "receipt", staff: false, extra: "supplier photo" },
      { href: "/menu", key: "menu", icon: "calculator", staff: false, extra: "recipe cost" },
      { href: "/items", key: "items", icon: "leaf", staff: false },
      { href: "/stock", key: "stock", icon: "box", staff: false, extra: "count waste inventory" },
      { href: "/alerts", key: "alerts", icon: "alert", staff: false },
    ],
  },
  {
    id: "team",
    key: "navGroupTeam",
    entries: [
      { href: "/schedule", key: "schedule", icon: "calendar", staff: true, extra: "shift rota" },
      { href: "/events", key: "events", icon: "star", staff: true },
      { href: "/swaps", key: "swaps", icon: "swap", staff: true },
      { href: "/team", key: "team", icon: "users", staff: false, extra: "staff employee password" },
    ],
  },
  {
    id: "money",
    key: "navGroupMoney",
    entries: [
      { href: "/drawer", key: "drawer", icon: "cash", staff: true, extra: "cash" },
      { href: "/finance", key: "finance", icon: "bank", staff: false, extra: "vat tax expenses" },
      { href: "/reports", key: "reports", icon: "chart", staff: false, extra: "sales" },
    ],
  },
  {
    id: "settings",
    key: "navGroupSettings",
    entries: [
      { href: "/settings", key: "posSettings", icon: "printer", staff: false, extra: "trn pin" },
      { href: "/stations", key: "stations", icon: "monitor", staff: false },
      { href: "/notifications", key: "notifications", icon: "bell", staff: true },
      { href: "/profile", key: "profile", icon: "user", staff: true, extra: "password" },
    ],
  },
];

/** The menu for this person, labelled in their language. Search also matches the other language. */
export function navGroups(t: Dict, isManager: boolean): NavGroup[] {
  return GROUPS.map((g) => ({
    id: g.id,
    label: t[g.key] as string,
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
