"use client";

import { useState, useTransition } from "react";
import qrcode from "qrcode-generator";
import type { Dict } from "@/lib/i18n";
import { customerQrLink } from "@/app/(pos)/pos/actions";

/** "Show their card (QR)": the customer scans it with their phone to open their own stamp card page. */
export default function CardQr({ t, customerId, className = "" }: { t: Dict; customerId: string; className?: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  function show() {
    setFailed(false);
    start(async () => {
      const link = await customerQrLink(customerId).catch(() => null);
      if (!link) return setFailed(true);
      const q = qrcode(0, "M");
      q.addData(link);
      q.make();
      setQr(q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }));
    });
  }

  if (qr) {
    return (
      <div className={`mx-auto w-52 rounded-2xl bg-white p-2 text-center ${className}`}>
        <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
        <p className="mt-1 text-xs text-black">{t.scanForCard}</p>
        <button type="button" onClick={() => setQr(null)} className="mt-1 text-xs font-semibold text-bean-600">
          {t.close}
        </button>
      </div>
    );
  }
  return (
    <span className={className}>
      <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={show}>
        {pending ? "…" : t.showCardQr}
      </button>
      {failed && <span className="ms-2 text-sm text-danger-ink">{t.error}</span>}
    </span>
  );
}
