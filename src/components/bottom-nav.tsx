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
    <nav data-keyboard-hide className="fixed inset-x-[max(0.75rem,var(--safe-start))] bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-(--z-nav) overflow-hidden glass-tab rounded-sheet md:hidden print:hidden">
      <ul className="mx-auto flex max-w-xl">
        {items.map((it) => {
          // A page that has no tab of its own lights up More, where it is listed.
          const own = items.some((x) => (x.href === "/" ? path === "/" : path === x.href || path.startsWith(`${x.href}/`)) && x.href !== "/more");
          const active = it.href === "/" ? path === "/" : it.href === "/more" ? !own : path === it.href || path.startsWith(`${it.href}/`);
          return (
            <li key={it.href} className="min-w-0 flex-1">
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-full min-h-[3.25rem] flex-col items-center justify-center gap-0.5 px-0.5 pt-1.5 pb-1 text-2xs leading-tight font-medium transition-colors [&>svg]:transition-transform [&>svg]:duration-(--duration-fast) active:[&>svg]:scale-90 ${
                  active ? "text-accent-ink" : "text-bean-500 active:text-bean-800"
                }`}
              >
                <Icon size="lg" name={it.icon} className="shrink-0" />
                <span className="w-full truncate text-center">{it.label}</span>
                {!!it.badge && (
                  <span className="absolute top-1 ms-7 count-dot">{it.badge}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
