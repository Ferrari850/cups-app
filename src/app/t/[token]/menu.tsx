"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Dict } from "@/lib/i18n";
import { fmtAED, type Locale } from "@/lib/format";
import { Icon } from "@/components/icons";
import Sheet from "@/components/sheet";
import StampDots from "@/components/stamp-card";
import { haptic } from "@/lib/feedback";
import {
  missingGroups,
  optionIndex,
  pairings,
  unitPrice,
  MAX_QTY,
  type CartLine,
  type TableMenu,
  type TableMenuItem,
  type TableOrderView,
} from "@/lib/table-order";
import { payAtCounterInstead, retryPayment, sendTableOrder, tableOrderStatus, type SendResult } from "../actions";

const nm = (r: { name: string; name_ar: string | null }, l: Locale) => (l === "ar" && r.name_ar ? r.name_ar : r.name);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Saved on the customer's phone, so a reload or a closed tab keeps the order and its tracking. */
const store = {
  get<T>(key: string): T | null {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
    } catch {
      return null;
    }
  },
  set(key: string, v: unknown) {
    try {
      if (v == null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* private mode: works for this visit only */
    }
  },
};

/** Ziina's smallest payment (AED); below it the order is paid at the counter. */
const MIN_ONLINE = 2;

type Picking = { item: TableMenuItem; options: string[]; qty: number; note: string; editKey?: string };

export default function TableMenuApp({
  t,
  locale,
  token,
  table,
  menu,
  loyalty,
  perReward,
  online = false,
  testPay = false,
  drive = false,
}: {
  t: Dict;
  locale: Locale;
  token: string;
  table: string;
  menu: TableMenu;
  loyalty: boolean;
  perReward: number;
  /** Customers can pay on their phone (Ziina). */
  online?: boolean;
  /** Ziina test mode: say so, nothing is charged. */
  testPay?: boolean;
  /** A drive-thru QR code: ask for the car. */
  drive?: boolean;
}) {
  const byId = useMemo(() => new Map(menu.items.map((i) => [i.id, i])), [menu.items]);
  const optById = useMemo(() => optionIndex(menu.groups), [menu.groups]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [car, setCar] = useState({ plate: "", color: "" });
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sending, start] = useTransition();
  const [tracking, setTracking] = useState<string | null>(null);
  const [showTrack, setShowTrack] = useState(false);
  const [last, setLast] = useState<CartLine[] | null>(null);
  const [pay, setPay] = useState<"online" | "counter">("online");
  const restored = useRef(false);
  const cartKey = `cups-table-cart:${token}`;
  const trackKey = `cups-table-track:${token}`;

  // Read what this phone saved: the order in progress, the order being tracked, the last order.
  useEffect(() => {
    const saved = store.get<CartLine[]>(cartKey);
    if (Array.isArray(saved)) setCart(saved.filter((l) => byId.has(l.item)));
    const tr = store.get<{ id: string; at: number }>(trackKey);
    if (tr && Date.now() - tr.at < 6 * 3600_000) {
      setTracking(tr.id);
      if (!saved?.length) setShowTrack(true);
    }
    // Back from Ziina's payment page: follow that order (the server checks the payment).
    const back = new URLSearchParams(window.location.search).get("o");
    if (back && /^[0-9a-f-]{36}$/i.test(back)) {
      store.set(trackKey, { id: back, at: Date.now() });
      setTracking(back);
      setShowTrack(true);
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }
    setPhone(store.get<string>("cups-table-phone") ?? "");
    const savedCar = store.get<{ plate?: string; color?: string }>("cups-car");
    if (savedCar) setCar({ plate: savedCar.plate ?? "", color: savedCar.color ?? "" });
    setLast(store.get<CartLine[]>("cups-table-last"));
    restored.current = true;
  }, [cartKey, trackKey, byId]);
  useEffect(() => {
    if (restored.current) store.set(cartKey, cart.length ? cart : null);
  }, [cart, cartKey]);

  const lineTotal = (l: Pick<CartLine, "item" | "options" | "qty">) => {
    const it = byId.get(l.item);
    return it ? r2(unitPrice(it, l.options, optById) * l.qty) : 0;
  };
  const total = r2(cart.reduce((s, l) => s + lineTotal(l), 0));
  const count = cart.reduce((s, l) => s + l.qty, 0);
  const popular = new Set(menu.popular.slice(0, 6));

  // Sections: Popular first (when there are enough best sellers), then the menu's own categories.
  const sections = useMemo(() => {
    const cats = new Map<string, TableMenuItem[]>();
    for (const it of menu.items) cats.set(it.category ?? "", [...(cats.get(it.category ?? "") ?? []), it]);
    const list = [...cats.entries()].map(([name, items], i) => ({ id: `cat-${i}`, name, items }));
    const top = menu.popular.slice(0, 6).map((id) => byId.get(id)).filter((i): i is TableMenuItem => !!i);
    return top.length >= 3 ? [{ id: "cat-popular", name: "", items: top, popular: true }, ...list] : list;
  }, [menu.items, menu.popular, byId]);

  const lastAvailable = (last ?? []).filter((l) => {
    const it = byId.get(l.item);
    return it && !it.sold_out && l.options.every((o) => optById.has(o)) && missingGroups(it, l.options, menu.groups).length === 0;
  });

  function open(it: TableMenuItem) {
    if (it.sold_out) return;
    haptic("tap");
    setPicking({ item: it, options: [], qty: 1, note: "" });
  }

  function addPicked(p: Picking) {
    const options = [...p.options].sort();
    setCart((ls) => {
      if (p.editKey) return ls.map((l) => (l.key === p.editKey ? { ...l, options, qty: p.qty, note: p.note.trim() } : l));
      const same = ls.find((l) => l.item === p.item.id && l.options.join() === options.join() && l.note === p.note.trim());
      if (same) return ls.map((l) => (l === same ? { ...l, qty: Math.min(MAX_QTY, l.qty + p.qty) } : l));
      return [...ls, { key: crypto.randomUUID(), item: p.item.id, options, qty: p.qty, note: p.note.trim() }];
    });
    haptic("success");
    setPicking(null);
  }

  function setQty(key: string, qty: number) {
    setCart((ls) => (qty < 1 ? ls.filter((l) => l.key !== key) : ls.map((l) => (l.key === key ? { ...l, qty: Math.min(MAX_QTY, qty) } : l))));
  }

  function orderAgain() {
    setCart(lastAvailable.map((l) => ({ ...l, key: crypto.randomUUID() })));
    setCartOpen(true);
  }

  function explain(r: Extract<SendResult, { ok: false }>) {
    const named = menu.items.find((i) => i.name === r.name);
    const name = named ? nm(named, locale) : (r.name ?? "");
    switch (r.error) {
      case "closed":
        return t.tmClosed;
      case "unavailable":
        return t.tmErrUnavailable.replace("{name}", name);
      case "options":
        return t.tmErrOptions.replace("{name}", name);
      case "phone":
        return t.tmErrPhone;
      case "plate":
        return t.tdErrPlate;
      case "busy":
        return t.tmErrBusy;
      case "pay_unavailable":
      case "pay_failed":
        return t.tmErrPay;
      case "quantity":
      case "too_big":
        return t.tmErrQty;
      case "empty":
        return t.tmEmpty;
      default:
        return t.tmErrFailed;
    }
  }

  const payOnline = online && pay === "online" && total >= MIN_ONLINE;

  function send() {
    setErr(null);
    if (!navigator.onLine) return setErr(t.tmOffline);
    if (drive && car.plate.replace(/[^\p{L}\p{N}]/gu, "").length < 2) {
      haptic("error");
      document.getElementById("car-plate")?.focus();
      return setErr(t.tdErrPlate);
    }
    start(async () => {
      const res = await sendTableOrder(token, {
        lines: cart.map((l) => ({ menu_item_id: l.item, qty: l.qty, options: l.options, note: l.note || undefined })),
        phone: loyalty ? phone : undefined,
        note,
        locale,
        pay: payOnline ? "online" : "counter",
        ...(drive ? { car_plate: car.plate, car_color: car.color } : {}),
      }).catch(() => null);
      if (!res) {
        haptic("error");
        return setErr(t.tmErrFailed);
      }
      if (!res.ok) {
        haptic("error");
        return setErr(explain(res));
      }
      haptic("success");
      store.set(trackKey, { id: res.id, at: Date.now() });
      store.set("cups-table-last", cart);
      if (phone.trim()) store.set("cups-table-phone", phone.trim());
      if (drive) store.set("cups-car", { plate: car.plate.trim().toUpperCase(), color: car.color.trim() });
      setLast(cart);
      setCart([]);
      setNote("");
      setCartOpen(false);
      setTracking(res.id);
      setShowTrack(true);
      window.scrollTo({ top: 0 });
      // To Ziina's page (Apple Pay, Google Pay, card). It sends the customer back here.
      // Ziina's payment box shows on the tracking screen when it's switched on; else Ziina's page.
      if (res.payUrl && !res.embedUrl) window.location.assign(res.payUrl);
    });
  }

  if (tracking && showTrack) {
    return (
      <Track
        t={t}
        locale={locale}
        token={token}
        id={tracking}
        table={table}
        onMore={() => setShowTrack(false)}
        onNew={() => {
          store.set(trackKey, null);
          setTracking(null);
          setShowTrack(false);
        }}
      />
    );
  }

  return (
    <>
      {tracking && (
        <button type="button" onClick={() => setShowTrack(true)} className="btn-secondary mb-3 w-full justify-between">
          <span className="flex items-center gap-2"><Icon name="clipboard" size="sm" /> {t.tmTrack}</span>
          <Icon name="chevron" size="sm" className="rtl:rotate-180" />
        </button>
      )}
      {!tracking && cart.length === 0 && lastAvailable.length > 0 && (
        <button type="button" onClick={orderAgain} className="btn-secondary mb-3 w-full justify-between">
          <span className="flex min-w-0 items-center gap-2">
            <Icon name="swap" size="sm" />
            <span className="truncate">{t.tmOrderAgain}</span>
          </span>
          <span className="num shrink-0">{fmtAED(lastAvailable.reduce((s, l) => s + lineTotal(l), 0), locale)}</span>
        </button>
      )}

      {/* Sections, sticky at the top while scrolling. A deliberate sideways strip on narrow phones. */}
      <nav aria-label={t.tmSections} className="sticky top-0 z-(--z-sticky) -mx-4 mb-4 glass-bar px-4 py-2">
        <ul className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {sections.map((s) => (
            <li key={s.id} className="shrink-0">
              <a href={`#${s.id}`} className="chip whitespace-nowrap">
                {"popular" in s ? t.tmPopular : s.name || t.all}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-6">
        {sections.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-16">
            <h2 id={`${s.id}-h`} className="h2 mb-2">{"popular" in s ? t.tmPopular : s.name || t.all}</h2>
            <ul className="grid grid-cols-2 gap-3 @lg:grid-cols-3 @3xl:grid-cols-4">
              {s.items.map((it) => (
                <li key={it.id} className="min-w-0">
                  <ItemCard it={it} t={t} locale={locale} popular={!("popular" in s) && popular.has(it.id)} onOpen={() => open(it)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {/* The order, always one tap away. */}
      {cart.length > 0 && (
        <div data-keyboard-hide className="fixed inset-x-0 bottom-0 z-(--z-nav) ps-[max(1rem,var(--safe-start))] pe-[max(1rem,var(--safe-end))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => setCartOpen(true)} className="btn-primary btn-lg mx-auto flex w-full max-w-3xl justify-between shadow-float">
            <span className="flex items-center gap-2">
              <Icon name="cart" size="sm" /> {t.tmViewOrder}
              <span className="count-dot num">{count}</span>
            </span>
            <span className="num">{fmtAED(total, locale)}</span>
          </button>
        </div>
      )}

      {picking && (
        <ItemSheet
          t={t}
          locale={locale}
          picking={picking}
          menu={menu}
          optById={optById}
          onChange={setPicking}
          onAdd={addPicked}
          onClose={() => setPicking(null)}
        />
      )}

      {cartOpen && !picking && (
        <Sheet onClose={() => (sending ? null : setCartOpen(false))} label={t.tmYourOrder} closeLabel={t.close} full>
          <h2 className="h2 mb-3 pe-10">{t.tmYourOrder} · {t.tqTable.replace("{n}", table)}</h2>
          {cart.length === 0 ? (
            <p className="muted py-6 text-center">{t.tmEmpty}</p>
          ) : (
            <ul className="list mb-4">
              {cart.map((l) => {
                const it = byId.get(l.item);
                if (!it) return null;
                return (
                  <li key={l.key} className="flex items-start gap-3 px-3 py-3">
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-start"
                      onClick={() => setPicking({ item: it, options: l.options, qty: l.qty, note: l.note, editKey: l.key })}
                    >
                      <span className="block font-semibold leading-tight">{nm(it, locale)}</span>
                      {l.options.length > 0 && (
                        <span className="block text-xs text-bean-600">{l.options.map((o) => (optById.get(o) ? nm(optById.get(o)!, locale) : "")).join(" · ")}</span>
                      )}
                      {l.note && <span className="block text-xs text-bean-600">* {l.note}</span>}
                      <span className="num mt-1 block text-sm font-semibold">{fmtAED(lineTotal(l), locale)}</span>
                    </button>
                    <Stepper t={t} value={l.qty} onChange={(q) => setQty(l.key, q)} min={0} />
                  </li>
                );
              })}
            </ul>
          )}

          {(() => {
            const pairs = pairings(cart, menu);
            if (!pairs.length) return null;
            return (
              <section className="mb-4" aria-labelledby="pairs-h">
                <h3 id="pairs-h" className="eyebrow mb-2">{t.tmGoesWith}</h3>
                <ul className="grid grid-cols-3 gap-2">
                  {pairs.map((it) => (
                    <li key={it.id} className="min-w-0">
                      <button type="button" onClick={() => open(it)} className="flex w-full flex-col overflow-hidden rounded-card border border-line bg-surface text-start pressable">
                        {it.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={it.image_url} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
                        ) : (
                          <span className="grid aspect-square w-full place-items-center bg-sunken text-bean-400"><Icon name="cup" size="lg" /></span>
                        )}
                        <span className="line-clamp-2 px-2 pt-1.5 text-xs font-semibold leading-tight">{nm(it, locale)}</span>
                        <span className="num px-2 pb-2 text-xs text-bean-600">+{fmtAED(it.price, locale)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })()}

          {drive && (
            <fieldset className="mb-4 space-y-2 rounded-card border border-line p-3">
              <legend className="flex items-center gap-2 px-1 font-semibold">
                <Icon name="car" className="text-accent-ink" /> {t.tdCarTitle}
              </legend>
              <p className="text-sm text-bean-700">{t.tdCarHint}</p>
              <div className="grid grid-cols-1 gap-2 @sm:grid-cols-2">
                <label className="block">
                  <span className="label">{t.tdPlate}</span>
                  <input
                    id="car-plate"
                    value={car.plate}
                    onChange={(e) => setCar({ ...car, plate: e.target.value.toUpperCase() })}
                    required
                    maxLength={15}
                    autoComplete="off"
                    autoCapitalize="characters"
                    dir="ltr"
                    className="input num text-lg font-bold tracking-wider"
                  />
                </label>
                <label className="block">
                  <span className="label">{t.tdColor} <span className="muted">({t.optional})</span></span>
                  <input value={car.color} onChange={(e) => setCar({ ...car, color: e.target.value })} maxLength={30} className="input" />
                </label>
              </div>
            </fieldset>
          )}

          {loyalty && (
            <div className="mb-4 space-y-2 rounded-card bg-accent-soft p-3">
              <div className="flex items-center gap-2 font-semibold">
                <Icon name="gift" className="text-accent-ink" /> {t.tmStampTitle}
              </div>
              <p className="text-sm text-bean-700">{t.tmStampHint.replace("{n}", String(perReward))}</p>
              <label className="block">
                <span className="label">{t.tmPhone} <span className="muted">({t.optional})</span></span>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  placeholder="05X XXX XXXX"
                  className="input num"
                />
              </label>
              <p className="text-xs text-bean-600">{t.tmPhonePrivacy}</p>
            </div>
          )}

          <label className="mb-4 block">
            <span className="label">{t.tmNote} <span className="muted">({t.optional})</span></span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className="input" />
          </label>

          <div className="mb-3 flex items-end justify-between border-t border-line-soft pt-3">
            <div>
              <div className="eyebrow">{t.total}</div>
              <div className="muted num text-xs">{t.vatIncluded}</div>
            </div>
            <div className="num text-2xl font-semibold">{fmtAED(total, locale)}</div>
          </div>
          {online && (
            <fieldset className="mb-3 space-y-2">
              <legend className="label">{t.tmPayHow}</legend>
              {(
                [
                  ["online", t.tmPayOnline, total < MIN_ONLINE ? t.tmPayOnlineMin.replace("{n}", fmtAED(MIN_ONLINE, locale)) : t.tmPayOnlineHint],
                  ["counter", t.tmPayCounter, t.tmPayCounterHint],
                ] as const
              ).map(([v, label, hint]) => (
                <label key={v} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-card border p-3 ${pay === v ? "border-accent bg-accent-soft" : "border-line"}`}>
                  <input type="radio" name="pay" value={v} checked={pay === v} onChange={() => setPay(v)} disabled={v === "online" && total < MIN_ONLINE} className="mt-1 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-xs text-bean-600">{hint}</span>
                  </span>
                </label>
              ))}
              {testPay && <p className="notice-warning text-xs">{t.tmPayTest}</p>}
            </fieldset>
          )}
          {err && <p role="alert" className="notice-danger mb-3">{err}</p>}
          {!payOnline && <p className="muted text-center text-xs">{t.tmPayNow}</p>}
          <div className="form-actions">
            <button type="button" className="btn-primary btn-lg w-full justify-between" disabled={!cart.length || sending} onClick={send}>
              <span>{sending ? t.tmSending : payOnline ? t.tmSendPay : t.tmSend}</span>
              <span className="num">{fmtAED(total, locale)}</span>
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function ItemCard({ it, t, locale, popular, onOpen }: { it: TableMenuItem; t: Dict; locale: Locale; popular: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={it.sold_out}
      className="flex h-full w-full flex-col overflow-hidden rounded-card border border-line bg-surface text-start shadow-card pressable disabled:opacity-(--state-disabled-opacity)"
    >
      {it.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={it.image_url} alt="" loading="lazy" decoding="async" className={`aspect-square w-full object-cover ${it.sold_out ? "grayscale" : ""}`} />
      ) : (
        <span className="grid aspect-square w-full place-items-center bg-sunken text-bean-400">
          <Icon name={it.station === "kitchen" ? "flame" : "cup"} size="xl" />
        </span>
      )}
      <span className="flex flex-1 flex-col gap-1 p-3">
        <span className="line-clamp-2 font-semibold leading-tight">{nm(it, locale)}</span>
        <span className="mt-auto flex flex-wrap items-center justify-between gap-1">
          <span className="num text-sm font-semibold text-bean-800">{fmtAED(it.price, locale)}</span>
          {it.sold_out ? <span className="badge-danger">{t.soldOut}</span> : popular ? <span className="badge-accent">{t.tmPopular}</span> : null}
        </span>
      </span>
    </button>
  );
}

function Stepper({ t, value, onChange, min = 1 }: { t: Dict; value: number; onChange: (n: number) => void; min?: number }) {
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label={t.tmQty}>
      <button type="button" className="icon-btn btn-secondary" aria-label={value <= 1 && min === 0 ? t.tmRemove : t.tmLess} disabled={value <= min} onClick={() => onChange(value - 1)}>
        {value <= 1 && min === 0 ? <Icon name="trash" size="sm" /> : <span aria-hidden className="text-lg font-semibold">−</span>}
      </button>
      <span className="num w-7 text-center font-semibold" aria-live="polite">{value}</span>
      <button type="button" className="icon-btn btn-secondary" aria-label={t.tmMore} disabled={value >= MAX_QTY} onClick={() => onChange(value + 1)}>
        <Icon name="plus" size="sm" />
      </button>
    </div>
  );
}

/** One item: its photo, the add-ons and bean/milk choices, how many, and a note. */
function ItemSheet({
  t,
  locale,
  picking,
  menu,
  optById,
  onChange,
  onAdd,
  onClose,
}: {
  t: Dict;
  locale: Locale;
  picking: Picking;
  menu: TableMenu;
  optById: ReturnType<typeof optionIndex>;
  onChange: (p: Picking) => void;
  onAdd: (p: Picking) => void;
  onClose: () => void;
}) {
  const it = picking.item;
  const groups = menu.groups.filter((g) => it.groups.includes(g.id));
  const missing = missingGroups(it, picking.options, menu.groups);
  const price = r2(unitPrice(it, picking.options, optById) * picking.qty);
  return (
    <Sheet onClose={onClose} label={nm(it, locale)} closeLabel={t.close}>
      {it.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={it.image_url} alt="" className="mb-3 mt-6 aspect-[4/3] w-full rounded-card object-cover sm:mt-4" />
      )}
      <div className="mb-4 flex items-start justify-between gap-3 pe-10">
        <h2 className="h2">{nm(it, locale)}</h2>
        <span className="num shrink-0 font-semibold">{fmtAED(it.price, locale)}</span>
      </div>
      <div className="space-y-4">
        {groups.map((g) => {
          const chosen = picking.options.filter((o) => optById.get(o)?.group === g.id);
          return (
            <fieldset key={g.id}>
              <legend className="mb-1.5 flex w-full items-center gap-2">
                <span className="font-semibold">{nm(g, locale)}</span>
                {g.min_select > 0 ? (
                  <span className={missing.includes(g) ? "badge-warning" : "badge-neutral"}>{t.tmRequired}</span>
                ) : (
                  g.max_select > 1 && <span className="muted text-xs">{t.tmUpTo.replace("{n}", String(g.max_select))}</span>
                )}
              </legend>
              <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                {g.options.map((o) => {
                  const on = picking.options.includes(o.id);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        let next = picking.options.filter((x) => x !== o.id);
                        if (!on) {
                          if (g.max_select === 1) next = next.filter((x) => optById.get(x)?.group !== g.id);
                          else if (chosen.length >= g.max_select) return;
                          next.push(o.id);
                        }
                        haptic("tap");
                        onChange({ ...picking, options: next });
                      }}
                      className={`flex min-h-11 items-center justify-between gap-2 rounded-control border px-3 py-2 text-start text-sm font-medium ${on ? "border-accent bg-accent text-on-accent" : "border-line bg-surface hover:bg-hover"}`}
                    >
                      <span className="min-w-0 break-words">{nm(o, locale)}</span>
                      {o.price !== 0 && <span className="num shrink-0 text-xs">+{fmtAED(o.price, locale)}</span>}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
        <label className="block">
          <span className="label">{t.tmItemNote}</span>
          <input value={picking.note} onChange={(e) => onChange({ ...picking, note: e.target.value })} maxLength={120} className="input" />
        </label>
      </div>
      <div className="form-actions items-center gap-3">
        <Stepper t={t} value={picking.qty} onChange={(q) => onChange({ ...picking, qty: q })} />
        <button type="button" className="btn-primary btn-lg min-w-0 flex-1 justify-between gap-2 px-4" disabled={missing.length > 0} onClick={() => onAdd(picking)}>
          <span className="shrink-0">{picking.editKey ? t.save : t.add}</span>
          <span className="num min-w-0 truncate">{fmtAED(price, locale)}</span>
        </button>
      </div>
    </Sheet>
  );
}

/** After sending: pay at the counter, then follow the order to "Ready", and see the stamps. */
function Track({ t, locale, token, id, table, onMore, onNew }: { t: Dict; locale: Locale; token: string; id: string; table: string; onMore: () => void; onNew: () => void }) {
  const [v, setV] = useState<TableOrderView | null>(null);
  const [failed, setFailed] = useState(false);
  const [switching, startSwitch] = useTransition();
  const [nudge, setNudge] = useState(0);
  const final = !!v && (v.status === "declined" || v.status === "expired" || v.stage === "done" || v.stage === "cancelled");

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (document.visibilityState === "visible") {
        const r = await tableOrderStatus(id).catch(() => undefined);
        if (!alive) return;
        if (r === undefined) setFailed(true);
        else {
          setFailed(false);
          setV((old) => {
            if (r?.stage === "ready" && old?.stage !== "ready") haptic("success");
            return r;
          });
          if (r && (r.status === "declined" || r.status === "expired" || r.stage === "done" || r.stage === "cancelled")) return;
        }
      }
      timer = setTimeout(tick, 5000);
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id, nudge]);

  // Ziina's box said the payment went through: the server checks it with Ziina before anything is made.
  const [checking, setChecking] = useState(false);
  const onBox = useCallback((status: string) => {
    if (status === "COMPLETED") {
      haptic("success");
      setChecking(true);
    }
    setNudge((n) => n + 1);
  }, []);

  function tryAgain() {
    startSwitch(async () => {
      const r = await retryPayment(token, id).catch(() => null);
      if (r && !r.embedUrl) return window.location.assign(r.payUrl);
      setNudge((n) => n + 1);
    });
  }

  function counterInstead() {
    startSwitch(async () => {
      await payAtCounterInstead(id).catch(() => false);
      setNudge((n) => n + 1);
    });
  }

  const steps = [t.tmStepSent, v?.status === "unpaid" ? t.tmStepPayOnline : v?.paidOnline ? t.tmStepPaidOnline : t.tmStepPaid, t.tmStepMaking, t.tmStepReady];
  // How far the order is: 1 = waiting for payment, 2 = being made, 3 = ready, 4 = handed over.
  const at = !v || v.status === "unpaid" || (v.status === "pending" && !v.paidOnline) ? 1 : v.stage === "ready" ? 3 : v.stage === "done" ? 4 : 2;

  return (
    <div className="space-y-4" aria-live="polite">
      <section className="card space-y-4">
        {v?.ticket != null ? (
          <div className="text-center">
            <div className="eyebrow">{t.tmTicket}</div>
            <div className="num text-figure font-semibold text-accent-ink">#{v.ticket}</div>
          </div>
        ) : (
          <div>
            <h2 className="h2">{t.tmSentTitle}</h2>
            <p className="muted text-sm">{t.tqTable.replace("{n}", v?.table ?? table)}{v ? <> · <span className="num">{fmtAED(v.total, locale)}</span></> : null}</p>
          </div>
        )}

        {v?.status === "declined" ? (
          <p className="notice-danger">{t.tmDeclined}</p>
        ) : v?.status === "expired" ? (
          <p className="notice-warning">{t.tmExpired}</p>
        ) : v?.stage === "cancelled" ? (
          <p className="notice-warning">{t.tmRefunded}</p>
        ) : (
          <>
            {v?.status === "unpaid" ? (
              <div className="space-y-2">
                {checking && !v.payFailed ? (
                  <p className="notice-info">{t.tmPayChecking}</p>
                ) : v.embedUrl && !v.payFailed ? (
                  <PayBox t={t} src={v.embedUrl} onStatus={onBox} />
                ) : (
                  <p className={v.payFailed ? "notice-warning" : "notice-info"}>{v.payFailed ? t.tmPayFailed : t.tmPayWaiting}</p>
                )}
                <div className="grid grid-cols-1 gap-2 @sm:grid-cols-2">
                  {v.payFailed ? (
                    <button type="button" className="btn-primary" disabled={switching} onClick={tryAgain}>{t.tmPayAgain}</button>
                  ) : (
                    !v.embedUrl && v.payUrl && <a href={v.payUrl} className="btn-primary">{t.tmPayAgain}</a>
                  )}
                  <button type="button" className="btn-secondary" disabled={switching} onClick={counterInstead}>{t.tmPayCounterInstead}</button>
                </div>
              </div>
            ) : v?.paidProblem ? (
              <p className="notice-warning">{t.tmPaidProblem}</p>
            ) : (
              at === 1 && <p className="notice-info font-semibold">{t.tmPayNow}</p>
            )}
            {at === 3 && <p className="notice-success text-center text-lg font-semibold">{t.tmReady}</p>}
            {at === 4 && <p className="notice-success text-center font-semibold">{t.tmHandedOver}</p>}
            <ol className="space-y-2">
              {steps.map((s, i) => {
                const done = i < at || at === 4;
                const now = i === at && at < 4;
                return (
                  <li key={s} className="flex items-center gap-3" aria-current={now ? "step" : undefined}>
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold ${done ? "bg-success text-on-status" : now ? "bg-accent text-on-accent" : "border border-line text-bean-500"}`}
                    >
                      {done ? <Icon name="check" size="sm" /> : <span className="num">{i + 1}</span>}
                    </span>
                    <span className={done || now ? "font-semibold" : "text-bean-600"}>{s}</span>
                  </li>
                );
              })}
            </ol>
          </>
        )}
        {failed && <p className="muted text-xs">{t.tmOffline}</p>}
      </section>

      {v?.card && (
        <section className="card space-y-3">
          <div className="flex items-end justify-between gap-2">
            <h2 className="h2">{t.myStampCard}</h2>
            <span className="num font-semibold text-accent-ink">{t.tmStampsNow.replace("{x}", String(v.card.stamps % v.card.per)).replace("{per}", String(v.card.per))}</span>
          </div>
          <StampDots filled={v.card.stamps % v.card.per} total={v.card.per} />
          {v.card.earned > 0 && <p className="text-sm font-semibold text-success-ink">{t.tmStampsAdded.replace("{n}", String(v.card.earned))}</p>}
          {v.card.link ? (
            <>
              <a href={v.card.link} className="btn-primary w-full">{t.tmGetCard}</a>
              <p className="muted text-xs">{t.tmGetCardHint}</p>
            </>
          ) : (
            <p className="muted text-sm">{t.tmCardUpdated}</p>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 gap-2 @sm:grid-cols-2">
        <button type="button" className="btn-secondary" onClick={onMore}>{t.tmOrderMore}</button>
        {final && <button type="button" className="btn-primary" onClick={onNew}>{t.tmNewOrder}</button>}
      </div>
    </div>
  );
}

/**
 * Ziina's payment box inside the page (embedded checkout): card, Apple Pay and Google Pay without
 * leaving the menu. It reports the result by message; only Ziina's own messages are listened to.
 */
function PayBox({ t, src, onStatus }: { t: Dict; src: string; onStatus: (status: string) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== "https://pay.ziina.com" || e.source !== frame.current?.contentWindow) return;
      const d = e.data as { type?: string; status?: string; data?: { status?: string } } | null;
      if (d?.type !== "ZIINA_PAYMENT_STATUS_CHANGE") return;
      const status = String(d.data?.status ?? d.status ?? "").toUpperCase();
      if (status) onStatus(status);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [onStatus]);
  return (
    <div className="relative overflow-hidden rounded-card border border-line">
      {!loaded && <div className="skeleton absolute inset-0" aria-hidden />}
      <iframe
        ref={frame}
        src={src}
        title={t.tmPayBox}
        allow="payment"
        onLoad={() => setLoaded(true)}
        className="relative block h-[51.25rem] w-full border-0"
      />
    </div>
  );
}
