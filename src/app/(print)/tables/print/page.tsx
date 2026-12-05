import Link from "next/link";
import qrcode from "qrcode-generator";
import { requireManager } from "@/lib/session";
import { dictionaries } from "@/lib/i18n";
import { siteUrl } from "@/lib/messaging";
import { missingTable } from "@/lib/pos";
import { DbUpdateNeeded } from "@/components/db-update";
import { spotName } from "@/lib/spot-words";
import PrintNow from "./print-now";

export const dynamic = "force-dynamic";

/**
 * QR cards to print: one for each table, and one for each drive-thru spot (menu board, lane or
 * parking spot), with its name and QR code in English and Arabic. Six to an A4 page. ?kind= prints
 * only tables or only the drive-thru. The QR code stays pure black on white so every phone camera reads it.
 */
export default async function PrintTables({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { supabase, t } = await requireManager();
  const { kind } = await searchParams;
  const [{ data, error }, { data: s }, base] = await Promise.all([
    supabase.from("dining_tables").select("*").eq("active", true).order("sort").order("label"),
    supabase.from("cafe_settings").select("name, name_ar").maybeSingle(),
    siteUrl(),
  ]);
  if (missingTable(error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  const { en, ar } = dictionaries;
  const wanted = (data ?? [])
    .filter((r) => !kind || (kind === "drive_thru") === (r.kind === "drive_thru"))
    .sort((a, b) => Number(a.kind === "drive_thru") - Number(b.kind === "drive_thru"));
  const cards = wanted.map((r) => {
    const q = qrcode(0, "M");
    q.addData(`${base}/t/${r.token}`);
    q.make();
    return { ...r, svg: q.createSvgTag({ cellSize: 8, margin: 4, scalable: true }) };
  });

  return (
    <main className="mx-auto max-w-4xl p-4 print:max-w-none print:p-0">
      <h1 className="sr-only">{t.tqPrint}</h1>
      <div className="mb-4 flex gap-2 print:hidden">
        <Link href="/tables" className="btn-secondary">{t.back}</Link>
        <PrintNow label={t.tqPrint} />
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2 print:gap-0">
        {cards.map((c) => (
          <li key={c.id} className="flex break-inside-avoid flex-col items-center gap-2 rounded-card border border-black bg-white p-6 text-center text-black print:h-[33vh] print:rounded-none print:border-dashed print:p-4">
            <div className="text-sm font-semibold uppercase tracking-widest">{s?.name ?? "CUPS"}{s?.name_ar ? ` · ${s.name_ar}` : ""}</div>
            <div className="text-3xl font-bold">
              {spotName(en, c.kind, c.label)} <span dir="rtl">· {spotName(ar, c.kind, c.label)}</span>
            </div>
            <div className="w-48 max-w-full print:w-40 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: c.svg }} />
            <div className="text-lg font-semibold">{en.tqScanToOrder} · <span dir="rtl">{ar.tqScanToOrder}</span></div>
            <div className="text-xs">{c.kind === "drive_thru" ? en.tdPrintHint : en.tqPayAtCounter}</div>
            <div className="text-xs" dir="rtl">{c.kind === "drive_thru" ? ar.tdPrintHint : ar.tqPayAtCounter}</div>
          </li>
        ))}
      </ul>
    </main>
  );
}
