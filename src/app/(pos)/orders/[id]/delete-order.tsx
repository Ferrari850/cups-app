"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Dict } from "@/lib/i18n";
import Sheet from "@/components/sheet";
import SubmitButton from "@/components/submit-button";
import { haptic, toast } from "@/lib/feedback";
import { deleteOrder } from "../actions";

/** Owner only: remove a test order completely, after a second confirm step in a sheet. */
export default function DeleteOrder({ id, ticket, total, t }: { id: string; ticket: number; total: string; t: Dict }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(deleteOrder, undefined);
  const router = useRouter();

  useEffect(() => {
    if (state?.ok) {
      haptic("success");
      toast(t.orderDeleted);
      router.replace("/orders");
    } else if (state?.error) haptic("error");
  }, [state, t, router]);

  return (
    <section className="card mt-3" aria-labelledby="delete-order-title">
      <h2 id="delete-order-title" className="font-semibold text-danger-ink">{t.deleteOrder}</h2>
      <p className="muted mt-1 text-sm">{t.deleteOrderHint}</p>
      <button type="button" className="btn-danger mt-3 w-full" onClick={() => setOpen(true)}>
        {t.deleteOrder}
      </button>
      {open && (
        <Sheet onClose={() => setOpen(false)} label={t.deleteOrder} closeLabel={t.close}>
          <form action={action} className="space-y-3">
            <input type="hidden" name="id" value={id} />
            <h2 className="h2 pe-10">{t.deleteOrderConfirm.replace("{n}", String(ticket)).replace("{total}", total)}</h2>
            <p className="text-sm text-danger-ink">{t.deleteOrderWarn}</p>
            {state?.error && (
              <p className="field-error" role="alert">{state.error === "owner" ? t.ownerOnly : state.error}</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
                {t.cancel}
              </button>
              <SubmitButton className="btn-danger-solid" pendingText={t.saving}>
                {t.deleteOrderYes}
              </SubmitButton>
            </div>
          </form>
        </Sheet>
      )}
    </section>
  );
}
