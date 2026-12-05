"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Dict } from "@/lib/i18n";
import { fmtAED, type Locale } from "@/lib/format";
import { itemPrice, optionPrice, type Channel, type ModGroup, type PosItem } from "@/lib/pos";
import type { MatchedLine, Reason, ReadOrder } from "@/lib/robot-match";
import { Icon } from "@/components/icons";
import { Badge } from "@/components/ui";
import Sheet from "@/components/sheet";
import { haptic, toast } from "@/lib/feedback";
import { ignoreDeliveryOrder, makeDeliveryOrder } from "./delivery-actions";

type Row = {
  id: string;
  channel_id: string;
  platform_ref: string;
  status: "review" | "placed" | "ignored";
  reasons: Reason[];
  customer_name: string | null;
  platform_total: number | null;
  lines: MatchedLine[];
  parsed: ReadOrder;
  screen_text: string | null;
  cancelled: boolean;
  handled_by: string | null;
  created_at: string;
  updated_at: string;
};

/** "Leave out" an add-on, keep it as a note, or one of the item's add-ons. */
const NOTE = "__note";
type Named = { name: string; name_ar: string | null };
const nm = (r: Named, l: Locale) => (l === "ar" && r.name_ar ? r.name_ar : r.name);

/**
 * Delivery orders the robot tablet read but wasn't sure about (migration 0022). They wait here
 * until someone picks the right item for each line and taps "Make the order"; the robot learns
 * those names. Orders it was sure about go straight to the bar and kitchen; a short message says so.
 */
export default function DeliveryInbox({
  t,
  locale,
  channels,
  items,
  groups,
}: {
  t: Dict;
  locale: Locale;
  channels: Channel[];
  items: PosItem[];
  groups: ModGroup[];
}) {
  const supabase = useRef(createClient()).current;
  const [list, setList] = useState<Row[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const seen = useRef<Map<string, string> | null>(null); // id -> status
  const chById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 2 * 86400_000).toISOString();
    const { data, error } = await supabase
      .from("delivery_orders")
      .select("id, channel_id, platform_ref, status, reasons, customer_name, platform_total, lines, parsed, screen_text, cancelled, handled_by, created_at, updated_at")
      .gte("updated_at", since)
      .order("created_at");
    if (error) {
      setMissing(/delivery_orders|relation|schema cache/i.test(error.message));
      return;
    }
    const rows = (data ?? []) as Row[];
    if (seen.current) {
      for (const r of rows) {
        const was = seen.current.get(r.id);
        const app = chById.get(r.channel_id)?.name ?? "";
        if (r.status === "placed" && was !== "placed" && !r.handled_by) {
          toast(t.drPlacedToast.replace("{app}", app).replace("{n}", r.platform_ref), "success");
        } else if (r.status === "review" && !was) {
          toast(t.drNew.replace("{app}", app), "info");
          haptic("tap");
        }
      }
    }
    seen.current = new Map(rows.map((r) => [r.id, r.status]));
    setList(rows.filter((r) => r.status === "review"));
  }, [supabase, chById, t]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel("delivery-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "delivery_orders" }, () => load())
      .subscribe();
    const poll = setInterval(load, 20_000); // backup if live updates drop
    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
    };
  }, [supabase, load]);

  if (missing || list.length === 0) return null;
  const current = list.find((r) => r.id === open) ?? null;

  return (
    <>
      <button type="button" onClick={() => setOpen(list[0].id)} className="notice-warning mb-2 flex w-full items-center gap-2 text-start font-semibold">
        <Icon name="bell" className="shrink-0" />
        <span className="min-w-0 flex-1">{t.drWaiting.replace("{n}", String(list.length))}</span>
        <span className="truncate text-sm font-normal">
          {list.map((r) => `${chById.get(r.channel_id)?.name ?? ""} #${r.platform_ref}`).join(" · ")}
        </span>
        <Icon name="chevron" size="sm" className="shrink-0 rtl:rotate-180" />
      </button>
      {current && (
        <Sheet onClose={() => setOpen(null)} label={t.drInbox} closeLabel={t.close} full>
          <h2 className="h2 mb-3 pe-10">{t.drInbox}</h2>
          {list.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-1" role="tablist" aria-label={t.drInbox}>
              {list.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  role="tab"
                  aria-selected={r.id === current.id}
                  className={r.id === current.id ? "chip chip-on" : "chip"}
                  onClick={() => setOpen(r.id)}
                >
                  {chById.get(r.channel_id)?.name} <bdi dir="ltr" className="num">#{r.platform_ref}</bdi>
                </button>
              ))}
            </div>
          )}
          <Review
            key={`${current.id}:${current.updated_at}`}
            row={current}
            ch={chById.get(current.channel_id)}
            t={t}
            locale={locale}
            items={items}
            groups={groups}
            onDone={() => {
              const rest = list.filter((r) => r.id !== current.id);
              setList(rest);
              setOpen(rest[0]?.id ?? null);
              load();
            }}
          />
        </Sheet>
      )}
    </>
  );
}

type Edit = { menu_item_id: string; addons: string[] /* option id, NOTE or "" */ };

export function Review({
  row,
  ch,
  t,
  locale,
  items,
  groups,
  onDone,
}: {
  row: Row;
  ch: Channel | undefined;
  t: Dict;
  locale: Locale;
  items: PosItem[];
  groups: ModGroup[];
  onDone: () => void;
}) {
  const [edits, setEdits] = useState<Edit[]>(() =>
    row.lines.map((l) => ({
      menu_item_id: l.menu_item_id ?? "",
      addons: l.addons.map((a) => (a.note ? NOTE : a.option_id ?? "")),
    })),
  );
  const [busy, setBusy] = useState(false);
  const [sureIgnore, setSureIgnore] = useState(false);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const sorted = useMemo(() => [...items].sort((a, b) => nm(a, locale).localeCompare(nm(b, locale), locale)), [items, locale]);
  const optionsFor = (id: string) => (itemById.get(id)?.groups ?? []).flatMap((g) => groupById.get(g)?.options ?? []);

  const total = useMemo(() => {
    if (!ch) return 0;
    let sum = 0;
    row.lines.forEach((l, i) => {
      const it = itemById.get(edits[i].menu_item_id);
      if (!it) return;
      const base = l.app_reward ? 0 : itemPrice(it, ch) ?? 0;
      const opts = optionsFor(it.id);
      const extra = edits[i].addons.reduce((s, id) => {
        const o = opts.find((x) => x.id === id);
        return s + (o ? optionPrice(o, ch) : 0);
      }, 0);
      sum += (base + extra) * l.qty;
    });
    return Math.round(sum * 100) / 100;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edits, ch, row.lines, itemById]);

  const ready = edits.every((e) => e.menu_item_id);
  const differs = row.platform_total != null && Math.abs(row.platform_total - total) > 0.5;

  async function make() {
    if (!ready) return toast(t.drPickAll, "error");
    setBusy(true);
    const res = await makeDeliveryOrder(
      row.id,
      row.lines.map((l, i) => {
        const opts = new Set(optionsFor(edits[i].menu_item_id).map((o) => o.id));
        const chosen = edits[i].addons;
        const notes = [l.note, ...l.addons.filter((_, j) => chosen[j] === NOTE).map((a) => a.source)];
        return {
          source: l.source,
          menu_item_id: edits[i].menu_item_id,
          qty: l.qty,
          options: chosen.filter((id) => opts.has(id)),
          // The line's own note plus add-ons kept as notes (once each).
          note: [...new Set(notes.filter(Boolean))].join(" · ") || null,
          app_reward: l.app_reward,
          addons: l.addons.map((a, j) => ({ source: a.source, option_id: opts.has(chosen[j]) ? chosen[j] : null, note: chosen[j] === NOTE })),
        };
      }),
    );
    setBusy(false);
    if (!res.ok) return toast(`${t.error}: ${res.error}`, "error");
    haptic("success");
    toast(t.drMade, "success");
    onDone();
  }

  async function ignore() {
    if (!sureIgnore) return setSureIgnore(true);
    setBusy(true);
    const res = await ignoreDeliveryOrder(row.id);
    setBusy(false);
    if (!res.ok) return toast(`${t.error}: ${res.error}`, "error");
    onDone();
  }

  const mins = Math.max(0, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 60_000));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-lg font-semibold">
            {ch?.name} <bdi dir="ltr" className="num">#{row.platform_ref}</bdi>
          </div>
          <div className="text-xs text-bean-600">
            {t.toMinAgo.replace("{n}", String(mins))}
            {row.customer_name && <> · <bdi>{row.customer_name}</bdi></>}
          </div>
        </div>
        {row.cancelled && <Badge tone="danger" dot>{t.drCancelled}</Badge>}
      </div>

      <ul className="flex flex-wrap gap-1" aria-label={t.drInbox}>
        {row.reasons.map((r) => (
          <li key={r}>
            <Badge tone="warning">{t[`drReason_${r}` as keyof Dict] ?? r}</Badge>
          </li>
        ))}
      </ul>

      <ol className="space-y-2">
        {row.lines.map((l, i) => {
          const opts = optionsFor(edits[i].menu_item_id);
          const selId = `dl-${row.id}-${i}`;
          return (
            <li key={i} className="rounded-card border border-line bg-surface p-3">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <div className="min-w-0 font-semibold">
                  <bdi dir="ltr" className="num">{l.qty}×</bdi> <bdi>{l.source}</bdi>
                  {l.app_reward && <Badge tone="success" className="ms-2">{t.drFree}</Badge>}
                </div>
                {l.line_total != null && <span className="num shrink-0 text-sm text-bean-600">{fmtAED(l.line_total, locale)}</span>}
              </div>
              <label htmlFor={selId} className="label">{t.drChooseItem}</label>
              <select
                id={selId}
                className="input"
                value={edits[i].menu_item_id}
                onChange={(e) => {
                  const v = e.target.value;
                  setEdits((es) => es.map((x, j) => (j === i ? { menu_item_id: v, addons: x.addons.map((a) => (a === NOTE ? NOTE : "")) } : x)));
                }}
              >
                <option value="">{t.drChooseItem}</option>
                {sorted.map((it) => (
                  <option key={it.id} value={it.id}>
                    {nm(it, locale)}
                  </option>
                ))}
              </select>
              {l.addons.map((a, j) => {
                const aid = `${selId}-a${j}`;
                return (
                  <div key={j} className="mt-2">
                    <label htmlFor={aid} className="label">
                      {t.drAddonFor.split("{name}")[0]}
                      <bdi>{a.source}</bdi>
                      {a.price != null && a.price > 0 && <bdi className="num"> (+{fmtAED(a.price, locale)})</bdi>}
                    </label>
                    <select
                      id={aid}
                      className="input"
                      value={edits[i].addons[j]}
                      onChange={(e) => {
                        const v = e.target.value;
                        setEdits((es) => es.map((x, k) => (k === i ? { ...x, addons: x.addons.map((y, m) => (m === j ? v : y)) } : x)));
                      }}
                    >
                      <option value="">{t.drLeaveOut}</option>
                      <option value={NOTE}>{t.drAsNote}</option>
                      {opts.map((o) => (
                        <option key={o.id} value={o.id}>
                          {nm(o, locale)}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
              {l.note && <p className="mt-2 text-xs font-semibold text-warning-ink">* {l.note}</p>}
            </li>
          );
        })}
      </ol>

      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-card bg-sunken p-2">
          <dt className="text-bean-600">{t.drAppTotal}</dt>
          <dd className="num font-semibold">{row.platform_total != null ? fmtAED(row.platform_total, locale) : "–"}</dd>
        </div>
        <div className={`rounded-card p-2 ${differs ? "bg-warning-muted" : "bg-sunken"}`}>
          <dt className="text-bean-600">{t.drOurTotal}</dt>
          <dd className={`num font-semibold ${differs ? "text-warning-ink" : ""}`}>{fmtAED(total, locale)}</dd>
        </div>
      </dl>

      {row.screen_text && (
        <details className="text-sm">
          <summary className="cursor-pointer text-bean-600">{t.drScreen}</summary>
          <pre dir="auto" className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-card bg-sunken p-2 text-xs">{row.screen_text}</pre>
        </details>
      )}
      <p className="muted text-xs">{t.drRemember}</p>

      <div className="flex gap-2">
        <button type="button" className={sureIgnore ? "btn-danger-solid btn-sm" : "btn-danger btn-sm"} disabled={busy} onClick={ignore}>
          {sureIgnore ? t.drIgnoreSure : t.drIgnore}
        </button>
        <button type="button" className="btn-primary flex-1" disabled={busy || !ready} onClick={make}>
          {t.drMake}
        </button>
      </div>
    </div>
  );
}
