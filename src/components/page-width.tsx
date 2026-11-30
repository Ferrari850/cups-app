"use client";

import { usePathname } from "next/navigation";

/** Pages with tables and side-by-side panels get the full width on a computer; the rest stay readable. */
const WIDE = ["/finance", "/reports", "/stock"];

export default function PageWidth({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const path = usePathname();
  const wide = WIDE.some((p) => path === p || path.startsWith(`${p}/`));
  return <div className={`mx-auto w-full ${wide ? "max-w-7xl" : "max-w-4xl"} ${className}`}>{children}</div>;
}
