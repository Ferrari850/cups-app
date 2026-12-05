"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Dict } from "@/lib/i18n";
import { fmtAED, type Locale } from "@/lib/format";
import { maskPhone } from "@/lib/customers";
import { TABLE_ORDER_TTL_MS, type SentLine } from "@/lib/table-order";
import { Icon } from "@/components/icons";
import Sheet from "@/components/sheet";
import { toast } from "@/lib/feedback";
import { spotName } from "@/lib/spot-words";

export type PendingTableOrder = {
  id: string;
  table_label: string;
  lines: SentLine[];
  total: number;
  phone: string | null;
  note: string | null;
  created_at: string;
  /** "drive_thru": sent from a drive-thru QR code, with the car. Missing before migration 0023. */
  kind?: string | null;
  channel_id?: string | null;
  car_plate?: string | null;
  car_color?: string | null;
  /** Paid online (Ziina) but the order couldn't go through by itself: why. */
  paid_at?: string | null;
  paid_amount?: number | null;
  problem?: string | null;
};

type Named = { name: string; name_ar: string | null };
const nm = (r: Named, l: Locale) => (l === "ar" && r.name_ar ? r.name_ar : r.name);

/**
 * Orders customers sent from their table (QR code), waiting at the POS. Nothing is made until a
 * cashier opens one here and takes the payment. Updates live; a short chime and a message when a
 * new one comes in.
 */
export default function TableInbox({
  t,
  locale,
  itemName,
  optionName,
  hasOrder,
  activeId,
  onOpen,
}: {
  t: Dict;
  locale: Locale;
  itemName: (id: string) => Named | undefined;
  optionName: (id: string) => Named | undefined;
  /** The POS already has items on the order: opening a table order replaces them (asks first). */
  hasOrder: boolean;
  activeId: string | null;
  onOpen: (o: PendingTableOrder) => void;
}) {
  const supabase = useRef(createClient()).current;
  const [list, setList] = useState<PendingTableOrder[]>([]);
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState<string | null>(null); // "replace:<id>" or "decline:<id>"
  const [now, setNow] = useState(0);
  const [missing, setMissing] = useState(false); // database update not run yet
  const seen = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);

  const chime = useCallback(() => {
    const ctx = audio.current;
    if (!ctx) return;
    for (const [i, f] of [988, 1319].entries()) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.25, ctx.currentTime + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.16 + 0.15);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.16);
      o.stop(ctx.currentTime + i * 0.16 + 0.16);
    }
  }, []);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - TABLE_ORDER_TTL_MS).toISOString();
    const { data, error } = await supabase
      .from("table_orders")
      .select("*")
      .eq("status", "pending")
      .gte("created_at", since)
      .order("created_at");
    if (error) {
      setMissing(/table_orders|relation|schema cache/i.test(error.message));
      return;
    }
    const rows = (data ?? []) as PendingTableOrder[];
    if (seen.current) {
      const fresh = rows.filter((r) => !seen.current!.has(r.id));
      if (fresh.length) {
        const o = fresh[fresh.length - 1];
        toast(o.kind === "drive_thru" ? t.tdNew.replace("{n}", [o.table_label, o.car_plate].filter(Boolean).join(" · ")) : t.toNew.replace("{n}", o.table_label), "info");
        chime();
      }
    }
    seen.current = new Set(rows.map((r) => r.id));
    setList(rows);
    setNow(Date.now());
  }, [supabase, t, chime]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel("table-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "table_orders" }, () => load())
      .subscribe();
    const poll = setInterval(load, 20_000); // backup if live updates drop
    // Browsers only allow sound after a tap: the first tap on the POS switches the chime on.
    const unlock = () => {
      try {
        audio.current ??= new AudioContext();
        audio.current.resume();
      } catch {
        /* no sound on this device */
      }
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
      window.removeEventListener("pointerdown", unlock);
    };
  }, [supabase, load]);

  if (missing) return null;
  const waiting = list.filter((o) => o.id !== activeId);

  async function decline(id: string) {
    setList((l) => l.filter((o) => o.id !== id));
    const { error } = await supabase.rpc("decline_table_order", { p_id: id });
    if (error) toast(`${t.error}: ${error.message}`, "error");
    load();
  }

  return (
    <>
      {waiting.length > 0 && (
        <button type="button" onClick={() => setOpen(true)} className="notice-info mb-2 flex w-full items-center gap-2 text-start font-semibold">
          <Icon name="bell" className="shrink-0" />
          <span className="min-w-0 flex-1">{t.toQrWaiting.replace("{n}", String(waiting.length))}</span>
          <span className="truncate text-sm font-normal">{waiting.map((o) => spotName(t, o.kind, o.table_label)).join(" · ")}</span>
          <Icon name="chevron" size="sm" className="shrink-0 rtl:rotate-180" />
        </button>
      )}
      {open && (
        <Sheet onClose={() => (setOpen(false), setSure(null))} label={t.toQrInbox} closeLabel={t.close}>
          <h2 className="h2 mb-3 pe-10">{t.toQrInbox}</h2>
          {waiting.length === 0 ? (
            <p className="muted py-6 text-center">{t.toQrNone}</p>
          ) : (
            <ul className="space-y-3">
              {waiting.map((o) => {
                const mins = Math.max(0, Math.floor(((now || Date.now()) - new Date(o.created_at).getTime()) / 60_000));
                return (
                  <li key={o.id} className="rounded-card border border-line bg-surface p-3">
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-lg font-semibold">{spotName(t, o.kind, o.table_label)}</div>
                        {o.kind === "drive_thru" && o.car_plate && (
                          <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                            <Icon name="car" size="sm" className="shrink-0" />
                            <span className="num tracking-wider" dir="ltr">{o.car_plate}</span>
                            {o.car_color && <span className="font-normal text-bean-700">· {o.car_color}</span>}
                          </div>
                        )}
                        <div className="text-xs text-bean-600">
                          {t.toMinAgo.replace("{n}", String(mins))}
                          {o.phone && <> · <Icon name="gift" size="xs" className="inline" /> <span className="num" dir="ltr">{maskPhone(o.phone)}</span></>}
                        </div>
                      </div>
                      <div className="num shrink-0 font-semibold">{fmtAED(o.total, locale)}</div>
                    </div>
                    <ul className="mb-2 space-y-0.5 text-sm">
                      {o.lines.map((l, i) => {
                        const it = itemName(l.menu_item_id);
                        return (
                          <li key={i}>
                            <b className="num">{l.qty}×</b> {it ? nm(it, locale) : "?"}
                            {l.options.length > 0 && (
                              <span className="text-bean-600"> · {l.options.map((x) => { const n = optionName(x); return n ? nm(n, locale) : ""; }).filter(Boolean).join(", ")}</span>
                            )}
                            {l.note && <span className="block ps-5 text-xs font-semibold text-warning-ink">* {l.note}</span>}
                          </li>
                        );
                      })}
                    </ul>
                    {o.note && <p className="mb-2 text-sm font-semibold text-warning-ink">* {o.note}</p>}
                    {o.paid_at && (
                      <p className="notice-warning mb-2 text-sm">
                        <b>{t.toPaidOnline.replace("{amount}", fmtAED(Number(o.paid_amount ?? o.total), locale))}</b> {t.toPaidProblem}
                        {o.problem && <span className="block text-xs">{o.problem}</span>}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className={sure === `decline:${o.id}` ? "btn-danger-solid btn-sm" : "btn-danger btn-sm"}
                        onClick={() => (sure === `decline:${o.id}` ? (setSure(null), decline(o.id)) : setSure(`decline:${o.id}`))}
                      >
                        {sure === `decline:${o.id}` ? t.toDeclineSure : t.toDecline}
                      </button>
                      <button
                        type="button"
                        className="btn-primary btn-sm flex-1"
                        onClick={() => {
                          if (hasOrder && sure !== `replace:${o.id}`) return setSure(`replace:${o.id}`);
                          setSure(null);
                          setOpen(false);
                          onOpen(o);
                        }}
                      >
                        {sure === `replace:${o.id}` ? t.toReplace : t.toOpen}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Sheet>
      )}
    </>
  );
}
