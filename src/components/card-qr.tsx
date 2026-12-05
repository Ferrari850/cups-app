"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import qrcode from "qrcode-generator";
import type { Dict } from "@/lib/i18n";
import { customerQrLink } from "@/app/(pos)/pos/actions";

/** "Show their card (QR)": the customer scans it with their phone to open their own stamp card page. */
export default function CardQr({
  t,
  customerId,
  className = "",
  auto = false,
  large = false,
}: {
  t: Dict;
  customerId: string;
  className?: string;
  /** Show the QR straight away (after a sale) instead of waiting for a tap. */
  auto?: boolean;
  /** Big enough to scan from across the counter. */
  large?: boolean;
}) {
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

  const asked = useRef(false);
  useEffect(() => {
    if (!auto || asked.current) return;
    asked.current = true;
    show();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  if (qr) {
    return (
      <div className={`mx-auto ${large ? "w-64 max-w-full" : "w-52"} rounded-2xl bg-white p-2 text-center ${className}`}>
        <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
        <p className={`mt-1 text-black ${large ? "text-sm font-semibold" : "text-xs"}`}>{t.scanForCard}</p>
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
