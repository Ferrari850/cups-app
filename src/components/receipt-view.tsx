import { fmtAED } from "@/lib/format";
import { invoiceNo, type Settings } from "@/lib/pos";
import type { ReceiptOrder } from "@/lib/receipt";

/**
 * The receipt itself, for 80 mm thermal paper (72 mm printed). Used by the receipt page and by the
 * POS when it prints an order taken offline (no server needed: it is drawn on the POS device).
 */
export default function ReceiptView({ o, st }: { o: ReceiptOrder; st: Settings | null }) {
  const en = "en" as const;
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dubai",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(o.taken_at ?? o.created_at));
  const total = Number(o.total);
  const vat = Number(o.vat);
  const offline = o.local_no != null;

  return (
    <article className="receipt" dir="ltr">
        <header className="text-center">
          <div className="text-lg font-bold">{st?.name ?? "CUPS"}</div>
          {st?.name_ar && <div className="text-base font-bold" dir="rtl">{st.name_ar}</div>}
          {st?.address && <div>{st.address}</div>}
          {st?.address_ar && <div dir="rtl">{st.address_ar}</div>}
          {st?.phone && <div className="num">{st.phone}</div>}
          {st?.trn && <div className="num">TRN {st.trn}</div>}
          <div className="mt-1 font-bold">{st?.trn ? "TAX INVOICE · فاتورة ضريبية" : "RECEIPT · إيصال"}</div>
          {o.status === "cancelled" && <div className="mt-1 border border-black font-bold">REFUNDED · مسترد</div>}
        </header>
        <div className="my-2 text-center text-3xl font-extrabold num">#{offline ? `L${o.local_no}` : o.ticket_no}</div>
        <div className="flex justify-between num"><span>{offline ? "OFFLINE" : invoiceNo(st?.invoice_prefix, o.invoice_no)}</span><span>{when}</span></div>
        {offline && <div className="text-center text-2xs">Saved offline · invoice no. given when sent · حُفظ بدون إنترنت</div>}
        <div className="flex justify-between">
          <span>{o.channels?.name}</span>
          {o.channels?.name_ar && <span dir="rtl">{o.channels.name_ar}</span>}
        </div>
        {(o.car_plate || o.parking_spot || o.table_no) && (
          <div className="num">{[o.table_no && `Table ${o.table_no}`, o.car_plate, o.car_color, o.parking_spot && `Spot ${o.parking_spot}`].filter(Boolean).join(" · ")}</div>
        )}
        {o.external_ref && <div className="num">Ref {o.external_ref}</div>}
        {(o.customer_name || o.customer_phone) && (
          <div className="flex justify-between gap-2">
            <span>{o.customer_name}</span>
            {o.customer_phone && <span className="num" dir="ltr">{o.customer_phone}</span>}
          </div>
        )}
        <hr className="my-2 border-dashed border-black" />
        <table className="w-full">
          <tbody>
            {[...o.order_lines].sort((a, b) => a.sort - b.sort).map((l) => (
              <tr key={l.id} className="align-top">
                <td className="num pe-1">{l.qty}×</td>
                <td className="w-full">
                  {l.name}
                  {l.name_ar && <div dir="rtl">{l.name_ar}</div>}
                  {l.modifiers.map((m) => (
                    <div key={m.id} className="ps-2 text-2xs">+ {m.name}{m.name_ar ? ` / ${m.name_ar}` : ""}</div>
                  ))}
                  {l.note && <div className="ps-2 text-2xs">* {l.note}</div>}
                </td>
                <td className="num ps-1 text-end whitespace-nowrap">{Number(l.line_total).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr className="my-2 border-dashed border-black" />
        <Row l="Subtotal excl. VAT · المجموع قبل الضريبة" r={(total - vat).toFixed(2)} />
        <Row l="VAT 5% · ضريبة القيمة المضافة" r={vat.toFixed(2)} />
        <div className="mt-1 flex justify-between text-base font-extrabold">
          <span>TOTAL · الإجمالي</span>
          <span className="num">{fmtAED(total, en)}</span>
        </div>
        <hr className="my-2 border-dashed border-black" />
        {o.payments.map((p, i) => (
          <Row key={i} l={p.amount < 0 ? `Refund ${p.method}` : p.method === "cash" ? "Cash · نقداً" : p.method === "card" ? "Card · بطاقة" : `${o.channels?.name ?? "App"}`} r={Number(p.amount).toFixed(2)} />
        ))}
        {o.in_draw && (
          <div className="mt-3 border-2 border-black p-2 text-center">
            <div className="font-bold">PRIZE DRAW ENTRY · مشارك في السحب</div>
            <div>We will call you if you win · سنتصل بك إذا فزت</div>
            {o.customer_name && <div className="mt-1 font-bold">{o.customer_name}</div>}
            {o.customer_phone && <div className="num text-base font-bold" dir="ltr">{o.customer_phone}</div>}
          </div>
        )}
        {(st?.receipt_footer || st?.receipt_footer_ar) && (
          <footer className="mt-3 text-center">
            {st?.receipt_footer && <div>{st.receipt_footer}</div>}
            {st?.receipt_footer_ar && <div dir="rtl">{st.receipt_footer_ar}</div>}
          </footer>
        )}
        {/* Blank paper before the cutter; the dot at its end stops the printer driver trimming it off. */}
        <div className="receipt-tail" aria-hidden="true" />
    </article>
  );
}

function Row({ l, r }: { l: string; r: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span>{l}</span>
      <span className="num">{r}</span>
    </div>
  );
}
