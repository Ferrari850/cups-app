"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

export type NavItem = { href: string; label: string; icon: IconName; badge?: number };

/**
 * Tab bar along the bottom edge of phones, like the phone's own apps: icon over label, the open
 * page in the brand color. At most five tabs; any page without its own tab lights up More. Hidden from md up (tablets, phones turned sideways, computers), which
 * get the side menu instead. Labels never go below 11px.
 */
export default function BottomNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 glass-bar border-t border-bean-200/80 pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
      <ul className="mx-auto flex max-w-xl px-[env(safe-area-inset-left)]">
        {items.map((it) => {
          // A page that has no tab of its own lights up More, where it is listed.
          const own = items.some((x) => (x.href === "/" ? path === "/" : path === x.href || path.startsWith(`${x.href}/`)) && x.href !== "/more");
          const active = it.href === "/" ? path === "/" : it.href === "/more" ? !own : path === it.href || path.startsWith(`${it.href}/`);
          return (
            <li key={it.href} className="min-w-0 flex-1">
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-full min-h-[3.25rem] flex-col items-center justify-center gap-0.5 px-0.5 pt-1.5 pb-1 text-[11px] leading-tight font-medium transition-colors [&>svg]:transition-transform [&>svg]:duration-100 active:[&>svg]:scale-90 ${
                  active ? "text-accent-ink" : "text-bean-500 active:text-bean-800"
                }`}
              >
                <Icon name={it.icon} className="h-6 w-6 shrink-0" />
                <span className="w-full truncate text-center">{it.label}</span>
                {!!it.badge && (
                  <span className="absolute top-1 ms-7 min-w-4 rounded-full bg-red-600 px-1 text-[10px] leading-4 text-white">{it.badge}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
