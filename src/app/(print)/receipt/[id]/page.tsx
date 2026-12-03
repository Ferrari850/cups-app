import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import type { Settings } from "@/lib/pos";
import { RECEIPT_SELECT, type ReceiptOrder } from "@/lib/receipt";
import ReceiptView from "@/components/receipt-view";
import PrintButton from "./print-button";

/** A made-up order for "Test print" in Settings, with Arabic, a modifier and a note. */
function sampleOrder(): ReceiptOrder {
  const line = (n: number, name: string, name_ar: string, qty: number, price: number, mods: ReceiptOrder["order_lines"][number]["modifiers"] = [], note: string | null = null) => ({
    id: `l${n}`, name, name_ar, qty, unit_price: price, line_total: qty * price, unit_cost: 0, note, sort: n, modifiers: mods,
  });
  return {
    id: "sample", invoice_no: 0, ticket_no: 0, created_at: new Date().toISOString(), status: "paid",
    total: 50, vat: 2.38, refunded: 0, refund_reason: null, car_plate: null, car_color: null, parking_spot: null,
    customer_name: null, customer_phone: null, external_ref: null, notes: null, staff_id: null,
    channels: { name: "Test print", name_ar: "طباعة تجريبية", code: "test" },
    order_lines: [
      line(1, "Spanish Latte", "سبانش لاتيه", 2, 18, [{ id: "m1", name: "Oat milk", name_ar: "حليب الشوفان", price: 0 }], "Less sugar"),
      line(2, "Pistachio Croissant", "كرواسون فستق", 1, 14),
    ],
    payments: [{ method: "cash", amount: 50, created_at: new Date().toISOString() }],
  };
}

/** VAT receipt for 80 mm thermal paper (72 mm printed). Prints from any device through the browser. */
export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string; embed?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase, t } = await getSession();
  const sample = id === "sample";
  const [{ data }, { data: s }] = await Promise.all([
    sample ? Promise.resolve({ data: sampleOrder() }) : supabase.from("orders").select(RECEIPT_SELECT).eq("id", id).maybeSingle(),
    supabase.from("cafe_settings").select("*").maybeSingle(),
  ]);
  if (!data) notFound();
  const o = data as unknown as ReceiptOrder;
  const embed = sp.embed === "1";
  const st = s as Settings | null;

  return (
    <main>
      <h1 className="sr-only">{t.printReceipt}</h1>
      <div className={embed ? "hidden" : "mx-auto my-3 flex w-[80mm] gap-2 print:hidden"}>
        <PrintButton label={t.printReceipt} auto={sp.print === "1"} embed={embed} />
      </div>
      <ReceiptView o={o} st={st} />
    </main>
  );
}
