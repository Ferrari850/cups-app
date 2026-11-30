"use client";

import { usePathname } from "next/navigation";

/**
 * Pages use the whole screen on a computer: lists and panels flow into columns.
 * Forms and one-off settings pages stay a comfortable reading width.
 */
const NARROW = [/^\/more$/, /^\/profile/, /\/new$/, /\/edit$/, /^\/stock\/count/, /^\/settings/];

export default function PageWidth({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const path = usePathname();
  const narrow = NARROW.some((r) => r.test(path));
  return <div className={`mx-auto w-full ${narrow ? "max-w-3xl" : "max-w-[100rem]"} ${className}`}>{children}</div>;
}
