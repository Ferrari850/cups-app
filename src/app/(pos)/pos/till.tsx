"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import type { Dict } from "@/lib/i18n";
import type { Locale } from "@/lib/format";
import { fmtAED } from "@/lib/format";
import { cashChange, parseAmount, splitPayments } from "@/lib/money";
import { itemPrice, optionOn, optionPrice, type Channel, type ModGroup, type PosItem, type Settings } from "@/lib/pos";
import { eposPrint } from "@/lib/epos";
import { Icon } from "@/components/icons";
import { enterDraw, findCustomer, lookupPlate, setSoldOut, type PastOrder } from "./actions";
import TableInbox, { type PendingTableOrder } from "./table-inbox";
import StampBox, { type Member } from "./stamp-box";
import StampDone from "./stamp-done";
import { earnsStamps, freeDrinks, stampsFor } from "@/lib/customers";
import { dubaiDate } from "@/lib/format";
import { getPrintJob } from "../receipt/actions";
import { effectiveMode, getPrintPrefs, markPrinted, printInFrame, printLocal, type PrintPrefs } from "@/lib/device-print";
import { markOffline, onSavedOrders, removeSaved, saveOrder, savedOrders, sendSaved, sentOrderId, updateSaved, type OrderPayload, type PlacedOrder, type SavedOrder } from "@/lib/offline-orders";
import { toTicket, type ReceiptOrder } from "@/lib/receipt";
import { ticketXml } from "@/lib/epos";
import ReceiptView from "@/components/receipt-view";
import Sheet from "@/components/sheet";
import { haptic, toast } from "@/lib/feedback";

// reward: a free drink from the stamp card (one cup; the drink is free, add-ons are still charged).
// appFree: a free drink from the delivery app's own loyalty (Beanz: buy 6, get 1). Same rules; the
// app pays nothing for it, but it still goes to the bar and comes out of stock.
type Line = { key: string; itemId: string; options: string[]; qty: number; note: string; reward?: boolean; appFree?: boolean };
type PayMode = "cash" | "card" | "split" | "app";

const nm = (r: { name: string; name_ar: string | null }, l: Locale) => (l === "ar" && r.name_ar ? r.name_ar : r.name);
const r2 = (n: number) => Math.round(n * 100) / 100;

export default function Till({
  t,
  locale,
  isManager,
  channels,
  items,
  groups,
  settings,
  drawerOpen,
  tableChannelId = null,
  driveChannelId = null,
}: {
  t: Dict;
  locale: Locale;
  isManager: boolean;
  channels: Channel[];
  items: PosItem[];
  groups: ModGroup[];
  settings: Settings | null;
  drawerOpen: boolean;
  /** The channel table (QR) orders are priced on: Walk-in. */
  tableChannelId?: string | null;
  /** The channel drive-thru QR orders are priced on: Drive-thru. */
  driveChannelId?: string | null;
}) {
  const [channelId, setChannelId] = useState(channels[0]?.id ?? "");
  const ch = channels.find((c) => c.id === channelId) ?? channels[0];
  const [cat, setCat] = useState<string>("");
  // Phones: hide the floating order bar once the order panel is on screen, so it never covers the pay buttons.
  const orderRef = useRef<HTMLElement>(null);
  const [orderInView, setOrderInView] = useState(false);
  useEffect(() => {
    const el = orderRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOrderInView(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const [q, setQ] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [picking, setPicking] = useState<{ item: PosItem; options: string[]; editKey?: string } | null>(null);
  const [car, setCar] = useState({ car_plate: "", car_color: "", parking_spot: "" });
  const [cust, setCust] = useState({ customer_name: "", customer_phone: "", external_ref: "", notes: "" });
  const [usual, setUsual] = useState<PastOrder[]>([]);
  // Stamp card: the customer's phone and what the database knows about them.
  const [member, setMember] = useState<Member | null>(null);
  // A table order (QR) opened in the POS: paying it sends it to the bar and kitchen with the table.
  const [table, setTable] = useState<{ id: string; label: string; drive: boolean } | null>(null);
  const loyaltyOn = settings?.loyalty_enabled !== undefined && !!settings.loyalty_enabled;
  const [paying, setPaying] = useState<PayMode | null>(null);
  const [tendered, setTendered] = useState("");
  const [splitCash, setSplitCash] = useState("");
  const [error, setError] = useState<string | null>(null);
  // local: the order was taken offline and is saved on this device (receipt drawn here).
  const [done, setDone] = useState<{ order: PlacedOrder; change: number; drawn: boolean; local?: SavedOrder; member?: Member | null; earn?: number } | null>(null);
  // Prize draw details asked on the payment screen (optional).
  const [draw, setDraw] = useState({ name: "", phone: "" });
  const [drawErr, setDrawErr] = useState<string | null>(null);
  const [printMsg, setPrintMsg] = useState<string | null>(null);
  const [soldOutMode, setSoldOutMode] = useState(false);
  const [online, setOnline] = useState(true);
  const [waiting, setWaiting] = useState(0); // orders saved on this device, not sent yet
  const [pending, start] = useTransition();
  // When the order can go in the prize draw, the Wi-Fi receipt waits until the cashier
  // enters or skips the draw, so the printed receipt shows the entry and the phone.
  const heldPrint = useRef<{ id: string; local?: SavedOrder } | null>(null);
  // This device's receipt printer (set in Settings > This device's printer).
  const [prefs, setPrefs] = useState<PrintPrefs>({ mode: "auto", auto: true, feed: 0, station: false });
  useEffect(() => setPrefs(getPrintPrefs()), []);
  const printMode = effectiveMode(prefs, settings?.printer_ip);
  const drawMin = Number(settings?.draw_min_total ?? 50);
  const drawOn = !!settings?.draw_enabled && !ch?.is_app;

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const optById = useMemo(() => {
    const m = new Map<string, ModGroup["options"][number] & { group: ModGroup }>();
    for (const g of groups) for (const o of g.options) m.set(o.id, { ...o, group: g });
    return m;
  }, [groups]);
  const cats = useMemo(() => [...new Set(items.map((i) => i.category ?? ""))].filter(Boolean), [items]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    const count = () => setWaiting(savedOrders().length);
    count();
    const off = onSavedOrders(count);
    return () => {
      off();
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // "Your usual?": look the plate up after typing stops.
  useEffect(() => {
    const plate = car.car_plate.trim();
    if (!ch?.needs_car || plate.length < 2) {
      setUsual([]);
      return;
    }
    const id = setTimeout(() => lookupPlate(plate).then(setUsual).catch(() => setUsual([])), 500);
    return () => clearTimeout(id);
  }, [car.car_plate, ch?.needs_car]);

  if (!ch) return <p className="card mt-4">{t.noChannels}</p>;

  const optPrice = (id: string) => {
    const o = optById.get(id);
    return o ? optionPrice(o, ch) : 0;
  };
  // The add-on groups an item offers on this channel (a Talabat-only deal is hidden elsewhere).
  const groupsOf = (it: PosItem) =>
    groups
      .filter((g) => it.groups.includes(g.id))
      .map((g) => ({ ...g, options: g.options.filter((o) => optionOn(o, ch)) }))
      .filter((g) => g.options.length > 0);
  const unitPrice = (l: Pick<Line, "itemId" | "options" | "reward" | "appFree">) => {
    const it = byId.get(l.itemId);
    if (!it) return 0;
    const free = l.reward || (l.appFree && ch.app_rewards);
    return r2((free ? 0 : itemPrice(it, ch) ?? 0) + l.options.reduce((s, o) => s + optPrice(o), 0));
  };
  const total = r2(lines.reduce((s, l) => s + unitPrice(l) * l.qty, 0));
  const count = lines.reduce((s, l) => s + l.qty, 0);
  // Stamp card: stamps this order earns, and free drinks still left to use on it.
  const stampLines = lines.map((l) => ({ category: byId.get(l.itemId)?.category, qty: l.qty, reward: l.reward || l.appFree }));
  const willEarn = member && loyaltyOn && settings ? stampsFor(stampLines, settings, dubaiDate()) : 0;
  const rewardsUsed = lines.filter((l) => l.reward).length;
  const freeLeft = member?.card?.found ? freeDrinks(member.card) - rewardsUsed : 0;
  const canBeFree = (l: Line) => !l.reward && !l.appFree && freeLeft > 0 && online && earnsStamps(byId.get(l.itemId)?.category, settings?.stamp_categories);
  // The app's own free drink (e.g. "Beanz reward"): any drink on a channel that offers it, online or offline.
  const appReward = t.appReward.replace("{name}", nm(ch, locale));
  const canBeAppFree = (l: Line) => !!ch.app_rewards && !l.reward && !l.appFree && earnsStamps(byId.get(l.itemId)?.category, settings?.stamp_categories);

  const shown = items.filter(
    (i) =>
      (!cat || i.category === cat) &&
      (!q || `${i.name} ${i.name_ar ?? ""}`.toLowerCase().includes(q.toLowerCase())),
  );

  function addLine(itemId: string, options: string[], qty = 1) {
    setLines((ls) => {
      const same = ls.find((l) => l.itemId === itemId && l.options.join() === [...options].sort().join() && !l.note && !l.reward && !l.appFree);
      if (same) return ls.map((l) => (l === same ? { ...l, qty: Math.min(99, l.qty + qty) } : l));
      return [...ls, { key: crypto.randomUUID(), itemId, options: [...options].sort(), qty, note: "" }];
    });
  }

  /** One cup of this line becomes the customer's free drink (stamp card, or the app's own reward). */
  function makeFree(key: string, kind: "reward" | "appFree" = "reward") {
    haptic("tap");
    setLines((ls) =>
      ls.flatMap((l) => {
        if (l.key !== key) return [l];
        if (l.qty === 1) return [{ ...l, [kind]: true }];
        return [{ ...l, qty: l.qty - 1 }, { ...l, key: crypto.randomUUID(), qty: 1, [kind]: true }];
      }),
    );
  }
  /** Another channel: an app's free drinks only exist on that app, so they go back to normal price. */
  function chooseChannel(id: string) {
    setChannelId(id);
    if (!channels.find((c) => c.id === id)?.app_rewards) setLines((ls) => ls.map((l) => (l.appFree ? { ...l, appFree: false } : l)));
  }
  /** The customer changed (or left the stamp card): free drinks go back to normal price. */
  function changeMember(m: Member | null) {
    setMember(m);
    if (!m?.card?.found) setLines((ls) => ls.map((l) => (l.reward ? { ...l, reward: false } : l)));
  }

  function tapItem(it: PosItem) {
    if (soldOutMode) {
      start(() => setSoldOut(it.id, !it.sold_out));
      return;
    }
    if (it.sold_out || itemPrice(it, ch) == null) return;
    haptic("tap");
    if (groupsOf(it).length) setPicking({ item: it, options: [] });
    else addLine(it.id, []);
  }

  /**
   * A customer's QR order: onto the POS, priced as dine-in (table) or drive-thru with the car
   * filled in, ready to take payment.
   */
  function openTableOrder(o: PendingTableOrder) {
    const ok = o.lines.filter((l) => {
      const it = byId.get(l.menu_item_id);
      return it && !it.sold_out && l.options.every((x) => optById.has(x));
    });
    if (ok.length < o.lines.length) toast(t.toSkipped, "info");
    const drive = o.kind === "drive_thru";
    const priceOn = drive ? [o.channel_id, driveChannelId].find((id) => id && channels.some((c) => c.id === id)) : tableChannelId;
    if (priceOn && channels.some((c) => c.id === priceOn)) chooseChannel(priceOn);
    setLines(ok.map((l) => ({ key: crypto.randomUUID(), itemId: l.menu_item_id, options: [...l.options].sort(), qty: l.qty, note: l.note ?? "" })));
    setCar(drive ? { car_plate: o.car_plate ?? "", car_color: o.car_color ?? "", parking_spot: o.table_label } : { car_plate: "", car_color: "", parking_spot: "" });
    setCust({ customer_name: "", customer_phone: "", external_ref: "", notes: o.note ?? "" });
    setUsual([]);
    setPaying(null);
    setError(null);
    setTable({ id: o.id, label: o.table_label, drive });
    const phone = o.phone;
    if (loyaltyOn && phone) {
      setMember({ phone });
      if (navigator.onLine) {
        findCustomer(phone)
          .then((r) => r.ok && setMember((m) => (m?.phone === phone ? { phone, card: r.customer } : m)))
          .catch(() => undefined);
      }
    } else setMember(null);
    toast((drive ? t.tdLoaded : t.toLoaded).replace("{n}", o.table_label), "info");
  }

  function releasePrint() {
    const held = heldPrint.current;
    heldPrint.current = null;
    if (held) autoPrint(held.id, held.local && latest(held.local));
  }

  /** Prints the receipt by itself after a sale, on whatever printer this device uses. */
  function autoPrint(orderId: string, local?: SavedOrder) {
    if (printMode === "wifi") wifiPrint(orderId, local).catch(() => setPrintMsg(t.printFailed));
    else if (printMode === "computer" && prefs.auto) computerPrint(orderId, local);
  }

  async function computerPrint(orderId: string, local?: SavedOrder) {
    setPrintMsg(t.printing);
    let ok: boolean;
    if (local) {
      // Offline: the receipt is drawn on this device, no server needed.
      updateSaved(local.ref, { printed: true });
      ok = await printLocal(<ReceiptView o={local.receipt} st={local.settings} />);
    } else {
      markPrinted(orderId);
      ok = await printInFrame(`/receipt/${orderId}`);
    }
    setPrintMsg(ok ? t.sentToPrinter : t.printFailed);
  }

  function reset() {
    releasePrint();
    setLines([]);
    setCar({ car_plate: "", car_color: "", parking_spot: "" });
    setCust({ customer_name: "", customer_phone: "", external_ref: "", notes: "" });
    setUsual([]);
    setMember(null);
    setTable(null);
    setPaying(null);
    setTendered("");
    setSplitCash("");
    setError(null);
    setDone(null);
    setPrintMsg(null);
    setDraw({ name: "", phone: "" });
    setDrawErr(null);
  }

  async function wifiPrint(orderId: string, local?: SavedOrder) {
    const job = local
      ? { ip: settings?.printer_ip ?? null, xml: ticketXml(toTicket(local.receipt, local.settings)) }
      : await getPrintJob(orderId);
    if (!job?.ip) return;
    setPrintMsg(t.printing);
    const res = await eposPrint(job.ip, job.xml);
    setPrintMsg(res.ok ? t.printed : `${t.printFailed} (${res.error})`);
  }

  function pay(mode: PayMode) {
    setError(null);
    // A deal from another channel (e.g. Talabat's breakfast coffee) left on the order after switching.
    const offChannel = lines.flatMap((l) => l.options.map((o) => optById.get(o))).find((o) => o && !optionOn(o, ch));
    if (offChannel) {
      haptic("error");
      return setError(`${t.addonNotOnChannel}: ${nm(offChannel, locale)}`);
    }
    let payments: { method: "cash" | "card" | "app"; amount: number }[] = [];
    let change = 0;
    if (mode === "app") payments = [{ method: "app", amount: total }];
    if (mode === "card") payments = [{ method: "card", amount: total }];
    if (mode === "cash") {
      const back = cashChange(total, tendered ? parseAmount(tendered) : total);
      if (back == null) {
        haptic("error");
        return setError(t.notEnoughCash);
      }
      change = back;
      payments = [{ method: "cash", amount: total }];
    }
    if (mode === "split") {
      const split = splitPayments(total, parseAmount(splitCash));
      if (!split) {
        haptic("error");
        return setError(t.splitHint);
      }
      payments = split;
    }
    // Only free drinks (no add-ons): nothing to pay.
    if (total === 0) payments = [];
    // Prize draw: optional, but if the cashier started filling it in it must be valid.
    const drawFilled = drawOn && total > drawMin && !!(draw.name.trim() || draw.phone.trim());
    if (drawFilled) {
      const digits = draw.phone.replace(/\D/g, "").length;
      if (draw.name.trim().length < 2) return setDrawErr(t.drawBadName);
      if (digits < 7 || digits > 15) return setDrawErr(t.drawBadPhone);
    }
    setDrawErr(null);
    const needsCar = ch.needs_car;
    const willPrint = prefs.station || printMode === "wifi" || (printMode === "computer" && prefs.auto);
    start(async () => {
      // Saved on this device first: if the internet is down the sale goes on and it is sent later.
      // A table order keeps its own id: it links the sale to the table, and opening it twice
      // (or on two tills) can never make a second order.
      const ref = table?.id ?? crypto.randomUUID();
      const takenAt = new Date().toISOString();
      const payload: OrderPayload = {
        channel_id: ch.id,
        lines: lines.map((l) => ({ menu_item_id: l.itemId, qty: l.qty, options: l.options, note: l.note || undefined, unit_price: unitPrice(l), reward: l.reward || undefined, app_reward: (l.appFree && ch.app_rewards) || undefined })),
        payments,
        ...(needsCar ? car : {}),
        ...cust,
        ...(member && loyaltyOn ? { loyalty_phone: member.phone } : {}),
        client_ref: ref,
        taken_at: takenAt,
      };
      const saved: SavedOrder = {
        ref,
        localNo: 0,
        takenAt,
        payload,
        draw: drawFilled ? { name: draw.name.trim(), phone: draw.phone.trim() } : undefined,
        receipt: localReceipt(ref, takenAt, payments, drawFilled),
        settings,
        printed: willPrint,
        tries: 0,
      };
      saveOrder(saved);
      const res = navigator.onLine ? await sendSaved(saved, 8000) : null;
      if (res?.kind === "refused") {
        // The customer is still here: show what is wrong (e.g. sold out) and let the cashier fix it.
        removeSaved(ref);
        haptic("error");
        setError(explain(res.error, t));
        return;
      }
      setPaying(null);
      if (res?.kind === "sent") {
        const drawn = drawFilled && !res.drawError;
        if (res.drawError) setDrawErr(explainDraw(res.drawError, t));
        setDone({ order: res.order, change, drawn, member, earn: willEarn });
        haptic("success");
        // Not entered on the payment screen: the done screen offers it again, so the receipt waits.
        if (drawOn && res.order.total > drawMin && !drawn) heldPrint.current = { id: res.order.id };
        else autoPrint(res.order.id);
        return;
      }
      // No connection: the order stays saved here and is sent by itself later.
      const local = markOffline(ref) ?? saved;
      const order = { id: ref, ticket_no: local.localNo, invoice_no: 0, total };
      setDone({ order, change, drawn: drawFilled, local, member, earn: willEarn });
      haptic("success");
      if (drawOn && total > drawMin && !drawFilled) heldPrint.current = { id: ref, local };
      else autoPrint(ref, local);
    });
  }

  /** The saved copy of an offline order as it is now (draw entered since), or the one given if it was sent meanwhile. */
  function latest(o: SavedOrder): SavedOrder {
    return savedOrders().find((x) => x.ref === o.ref) ?? o;
  }

  /** The receipt for an order, drawn from what is on screen (for printing with no connection). */
  function localReceipt(ref: string, takenAt: string, payments: { method: string; amount: number }[], drawFilled: boolean): ReceiptOrder {
    const s = (v: string) => v.trim() || null;
    return {
      id: ref,
      invoice_no: 0,
      ticket_no: 0,
      created_at: takenAt,
      taken_at: takenAt,
      status: "paid",
      total,
      vat: r2(total - total / 1.05),
      refunded: 0,
      refund_reason: null,
      car_plate: ch.needs_car ? s(car.car_plate.toUpperCase()) : null,
      car_color: ch.needs_car ? s(car.car_color) : null,
      parking_spot: ch.needs_car ? s(car.parking_spot) : null,
      table_no: table && !table.drive ? table.label : null,
      customer_name: s(cust.customer_name) ?? (drawFilled ? s(draw.name) : null),
      customer_phone: drawFilled ? s(draw.phone) : s(cust.customer_phone),
      in_draw: drawFilled,
      external_ref: s(cust.external_ref),
      notes: s(cust.notes),
      staff_id: null,
      channels: { name: ch.name, name_ar: ch.name_ar, code: ch.code },
      order_lines: lines.map((l, i) => {
        const it = byId.get(l.itemId)!;
        return {
          id: l.key,
          name: it.name,
          name_ar: it.name_ar,
          qty: l.qty,
          unit_price: unitPrice(l),
          line_total: r2(unitPrice(l) * l.qty),
          unit_cost: 0,
          note: [l.reward ? t.freeDrink : l.appFree ? appReward : "", l.note.trim()].filter(Boolean).join(" · ") || null,
          sort: i + 1,
          modifiers: l.options.map((id) => {
            const o = optById.get(id);
            return { id, name: o?.name ?? "", name_ar: o?.name_ar ?? null, price: optPrice(id) };
          }),
        };
      }),
      payments: payments.map((p) => ({ ...p, created_at: takenAt })),
    };
  }

  function repeat(o: PastOrder) {
    for (const l of o.lines) {
      if (!l.menu_item_id || !byId.has(l.menu_item_id)) continue;
      const it = byId.get(l.menu_item_id)!;
      if (it.sold_out) continue;
      addLine(l.menu_item_id, (l.modifiers ?? []).map((m) => m.id).filter((id) => optById.has(id)), l.qty);
    }
    if (o.customer_name && !cust.customer_name) setCust((c) => ({ ...c, customer_name: o.customer_name ?? "" }));
    if (o.car_color && !car.car_color) setCar((c) => ({ ...c, car_color: o.car_color ?? "" }));
  }

  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_320px] lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-4">
      {/* Menu side */}
      <section className="min-w-0">
        <TableInbox
          t={t}
          locale={locale}
          itemName={(id) => byId.get(id)}
          optionName={(id) => optById.get(id)}
          hasOrder={lines.length > 0}
          activeId={table?.id ?? null}
          onOpen={openTableOrder}
        />
        {!online && <p className="mb-2 rounded-2xl bg-warning-muted px-3 py-2 text-sm font-semibold text-warning-ink">{t.offline}</p>}
        {online && waiting > 0 && (
          <p className="notice-warning mb-2 px-3 py-2 text-sm font-semibold">{t.offlineWaiting.replace("{n}", String(waiting))}</p>
        )}
        {!drawerOpen && (
          <Link href="/drawer" className="mb-2 block rounded-2xl bg-warning-muted px-3 py-2 text-sm font-semibold text-warning-ink">
            {t.drawerClosedHint}
          </Link>
        )}
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
          {channels.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => chooseChannel(c.id)}
              className={`btn shrink-0 border ${c.id === ch.id ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-bean-700 hover:bg-hover"}`}
            >
              {nm(c, locale)}
            </button>
          ))}
        </div>
        <div className="mb-2 flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} className="input" />
          {isManager && (
            <button
              type="button"
              onClick={() => setSoldOutMode((v) => !v)}
              className={`btn shrink-0 ${soldOutMode ? "bg-danger text-on-status" : "btn-secondary"}`}
            >
              {t.soldOut}
            </button>
          )}
        </div>
        {soldOutMode && <p className="mb-2 text-sm font-semibold text-danger-ink">{t.soldOutModeHint}</p>}
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
          {["", ...cats].map((c) => (
            <button
              key={c || "all"}
              type="button"
              onClick={() => setCat(c)}
              className={`flex min-h-10 shrink-0 items-center rounded-md px-3 text-sm font-medium transition-colors fine:min-h-8 ${cat === c ? "bg-bean-900 text-page" : "text-bean-700 hover:bg-bean-100"}`}
            >
              {c || t.all}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 min-[340px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {shown.map((it) => {
            const price = itemPrice(it, ch);
            const off = it.sold_out || price == null;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => tapItem(it)}
                disabled={pending && soldOutMode}
                className={`flex min-h-20 flex-col justify-between overflow-hidden rounded-lg border text-start transition-[background-color,border-color,transform] duration-(--duration-fast) active:duration-(--duration-instant) ${
                  off ? "border-line-soft bg-bean-100 text-bean-500" : "border-line bg-surface hover:border-bean-300 active:scale-[0.97] active:bg-bean-50"
                } ${soldOutMode ? "ring-2 ring-danger-line" : ""} ${it.image_url ? "pb-2" : "p-2"}`}
              >
                {it.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={it.image_url} alt="" loading="lazy" decoding="async" className={`mb-1.5 aspect-square w-full object-cover ${off ? "opacity-40 grayscale" : ""}`} />
                )}
                <span className={`line-clamp-2 text-sm font-medium leading-tight ${it.image_url ? "px-2" : ""}`}>{nm(it, locale)}</span>
                <span className={`mt-1 flex items-end justify-between gap-1 ${it.image_url ? "px-2" : ""}`}>
                  <span className="num text-sm font-semibold text-bean-800">{price != null ? fmtAED(price, locale) : t.noPriceSet}</span>
                  {it.sold_out && <span className="badge-danger">{t.soldOut}</span>}
                  {!it.sold_out && groupsOf(it).length > 0 && <span className="text-xs text-bean-500">+</span>}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Order side */}
      <aside ref={orderRef} id="order" className="scroll-mt-20 pb-24 md:sticky md:top-[4.5rem] md:max-h-[calc(100dvh-5.25rem)] md:self-start md:overflow-y-auto md:pb-0">
        <div className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="h2">{t.order} · {nm(ch, locale)}</h2>
            {lines.length > 0 && (
              <button type="button" onClick={reset} className="text-sm font-semibold text-danger-ink">
                {t.clear}
              </button>
            )}
          </div>

          {table && (
            <p className="notice-info flex items-center justify-between gap-2 px-3 py-2 text-sm font-semibold">
              <span>{(table.drive ? t.tdFrom : t.toFromTable).replace("{n}", table.label)}</span>
              <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => setTable(null)}>
                {t.toQrDetach}
              </button>
            </p>
          )}

          {ch.needs_car && (
            <div className="space-y-2 rounded-2xl bg-bean-50 p-2">
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={car.car_plate}
                  onChange={(e) => setCar({ ...car, car_plate: e.target.value.toUpperCase() })}
                  placeholder={t.carPlate}
                  className="input col-span-3 num text-lg font-bold tracking-wider"
                />
                <input value={car.car_color} onChange={(e) => setCar({ ...car, car_color: e.target.value })} placeholder={t.carColor} className="input col-span-2" />
                <input value={car.parking_spot} onChange={(e) => setCar({ ...car, parking_spot: e.target.value })} placeholder={t.spot} className="input num" />
              </div>
              {usual.length > 0 && (
                <div>
                  <div className="eyebrow mb-1">{t.yourUsual}</div>
                  <ul className="space-y-1">
                    {usual.map((o) => (
                      <li key={o.id}>
                        <button type="button" onClick={() => repeat(o)} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-start text-sm hover:bg-hover">
                          {o.customer_name && <b>{o.customer_name}: </b>}
                          {o.lines.map((l) => `${l.qty}× ${nm(l, locale)}`).join(", ")}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          {ch.is_app && (
            <input
              value={cust.external_ref}
              onChange={(e) => setCust({ ...cust, external_ref: e.target.value })}
              placeholder={t.appOrderNo}
              className="input num"
            />
          )}

          {loyaltyOn && (
            <StampBox t={t} locale={locale} online={online} isManager={isManager} member={member} onChange={changeMember} willEarn={willEarn} freeLeft={freeLeft} />
          )}

          {lines.length === 0 ? (
            <p className="muted py-6 text-center">{t.tapToAdd}</p>
          ) : (
            <ul className="max-h-[45dvh] space-y-1.5 overflow-y-auto">
              {lines.map((l) => {
                const it = byId.get(l.itemId);
                if (!it) return null;
                return (
                  <li key={l.key} className="rounded-lg border border-line p-2">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium leading-tight">
                          {nm(it, locale)}
                          {l.reward && <span className="badge ms-1.5 bg-success-muted text-success-ink">{t.freeDrink}</span>}
                          {l.appFree && <span className="badge ms-1.5 bg-success-muted text-success-ink">{appReward}</span>}
                        </div>
                        {l.options.length > 0 && (
                          <div className="text-xs text-bean-600">
                            {l.options.map((o) => (optById.get(o) ? nm(optById.get(o)!, locale) : "")).join(" · ")}
                          </div>
                        )}
                        <input
                          value={l.note}
                          onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, note: e.target.value } : x)))}
                          placeholder={t.lineNote}
                          className="mt-1 w-full bg-transparent text-xs text-bean-700 outline-none placeholder:text-bean-500"
                        />
                      </div>
                      <div className="num shrink-0 font-bold">{fmtAED(unitPrice(l) * l.qty, locale)}</div>
                    </div>
                    <div className="mt-1 flex items-center gap-1">
                      <button
                        type="button"
                        className="btn-secondary btn-sm w-11 fine:w-9"
                        onClick={() =>
                          setLines((ls) => ls.flatMap((x) => (x.key !== l.key ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : [])))
                        }
                      >
                        −
                      </button>
                      <span className="num w-8 text-center font-bold">{l.qty}</span>
                      <button
                        type="button"
                        className="btn-secondary btn-sm w-11 fine:w-9"
                        disabled={l.reward || l.appFree}
                        onClick={() => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: Math.min(99, x.qty + 1) } : x)))}
                      >
                        +
                      </button>
                      {canBeFree(l) && (
                        <button type="button" className="btn-sm rounded-xl bg-success-muted px-2 font-semibold text-success-ink" onClick={() => makeFree(l.key)}>
                          <Icon size="sm" name="gift" /> {t.makeFree}
                        </button>
                      )}
                      {canBeAppFree(l) && (
                        <button type="button" className="btn-sm rounded-xl bg-success-muted px-2 font-semibold text-success-ink" onClick={() => makeFree(l.key, "appFree")}>
                          <Icon size="sm" name="gift" /> {appReward}
                        </button>
                      )}
                      {(l.reward || l.appFree) && (
                        <button
                          type="button"
                          className="btn-sm rounded-xl px-2 text-sm font-semibold text-bean-600"
                          onClick={() => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, reward: false, appFree: false } : x)))}
                        >
                          {t.undoFree}
                        </button>
                      )}
                      {(groupsOf(it).length > 0 || l.options.length > 0) && (
                        <button
                          type="button"
                          className="btn-secondary btn-sm ms-auto"
                          onClick={() => setPicking({ item: it, options: l.options, editKey: l.key })}
                        >
                          {t.edit}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <details className="rounded-lg border border-line px-3 py-2 text-sm">
            <summary className="cursor-pointer font-medium">{t.customerAndNotes}</summary>
            <div className="mt-2 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input value={cust.customer_name} onChange={(e) => setCust({ ...cust, customer_name: e.target.value })} placeholder={t.customerName} className="input" />
                <input value={cust.customer_phone} onChange={(e) => setCust({ ...cust, customer_phone: e.target.value })} placeholder={t.phone} type="tel" dir="ltr" className="input" />
              </div>
              <input value={cust.notes} onChange={(e) => setCust({ ...cust, notes: e.target.value })} placeholder={t.orderNote} className="input" />
            </div>
          </details>

          <div className="flex items-end justify-between border-t border-line-soft pt-3">
            <div>
              <div className="eyebrow">{t.total}</div>
              <div className="muted num text-xs">
                {count} · {t.vatIncluded} {fmtAED(total - total / 1.05, locale)}
              </div>
            </div>
            <div className="num text-3xl font-semibold tracking-tight">{fmtAED(total, locale)}</div>
          </div>

          {error && !paying && <p className="notice-danger">{error}</p>}

          {ch.is_app ? (
            <button type="button" className="btn-primary w-full py-4 text-base" disabled={!lines.length || pending} onClick={() => pay("app")}>
              {pending ? t.saving : `${t.paidInApp} ${nm(ch, locale)}`}
            </button>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <button type="button" className="btn-primary py-4 text-base" disabled={!lines.length} onClick={() => setPaying("cash")}>
                {t.cash}
              </button>
              <button type="button" className="btn-primary py-4 text-base" disabled={!lines.length} onClick={() => setPaying("card")}>
                {t.card}
              </button>
              <button type="button" className="btn-secondary py-4 text-base" disabled={!lines.length} onClick={() => setPaying("split")}>
                {t.split}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Floating total on phones */}
      {lines.length > 0 && !orderInView && (
        <a href="#order" data-keyboard-hide className="fixed start-[max(0.75rem,var(--safe-start))] end-[max(0.75rem,var(--safe-end))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-(--z-nav) flex min-h-12 items-center justify-between rounded-xl bg-accent px-4 py-3 font-semibold text-on-accent shadow-float md:hidden"
          onClick={(e) => {
            e.preventDefault();
            document.querySelector("aside")?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          <span>{t.order} ({count})</span>
          <span className="num">{fmtAED(total, locale)}</span>
        </a>
      )}

      {/* Add-on picker */}
      {picking && (
        <Sheet onClose={() => setPicking(null)} label={nm(picking.item, locale)} closeLabel={t.close}>
          <h2 className="h2 mb-3 pe-10">{nm(picking.item, locale)}</h2>
          <div className="max-h-[60dvh] space-y-4 overflow-y-auto">
            {groupsOf(picking.item).map((g) => {
                const chosen = picking.options.filter((o) => optById.get(o)?.group.id === g.id);
                return (
                  <div key={g.id}>
                    <div className="eyebrow mb-1.5">
                      {nm(g, locale)} {g.min_select > 0 && <span className="text-danger-ink">*</span>}
                      {g.max_select > 1 && <span className="ms-1 normal-case">(≤ {g.max_select})</span>}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {g.options.map((o) => {
                        const on = picking.options.includes(o.id);
                        return (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              let next = picking.options.filter((x) => x !== o.id);
                              if (!on) {
                                if (g.max_select === 1) next = next.filter((x) => optById.get(x)?.group.id !== g.id);
                                else if (chosen.length >= g.max_select) return;
                                next.push(o.id);
                              }
                              setPicking({ ...picking, options: next });
                            }}
                            className={`rounded-lg border p-3 text-start text-sm font-medium ${on ? "border-accent bg-accent text-on-accent" : "border-line bg-surface hover:bg-hover"}`}
                          >
                            {nm(o, locale)}
                            {optPrice(o.id) !== 0 && <span className="num block text-xs opacity-80">+{fmtAED(optPrice(o.id), locale)}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
          {(() => {
            const missing = groupsOf(picking.item).some(
              (g) => picking.options.filter((o) => optById.get(o)?.group.id === g.id).length < g.min_select,
            );
            return (
              <button
                type="button"
                className="btn-primary mt-4 w-full py-3 text-base"
                disabled={missing}
                onClick={() => {
                  if (picking.editKey) {
                    setLines((ls) => ls.map((l) => (l.key === picking.editKey ? { ...l, options: [...picking.options].sort() } : l)));
                  } else addLine(picking.item.id, picking.options);
                  setPicking(null);
                }}
              >
                {picking.editKey ? t.save : t.addToOrder} ·{" "}
                <span className="num">{fmtAED(unitPrice({ itemId: picking.item.id, options: picking.options }), locale)}</span>
              </button>
            );
          })()}
        </Sheet>
      )}

      {/* Payment */}
      {paying && (
        <Sheet onClose={() => (pending ? null : (setPaying(null), setError(null)))} closeLabel={t.close}>
          <div className="mb-4 flex items-end justify-between pe-10 sm:pe-8">
            <h2 className="h2">{paying === "cash" ? t.cash : paying === "card" ? t.card : t.split}</h2>
            <div className="num text-3xl font-semibold">{fmtAED(total, locale)}</div>
          </div>
          {paying === "cash" && (
            <>
              <label className="block">
                <span className="label">{t.cashGiven}</span>
                <input value={tendered} onChange={(e) => setTendered(e.target.value)} inputMode="decimal" placeholder={total.toFixed(2)} className="input num mb-2 text-2xl font-bold" autoFocus />
              </label>
              <div className="mb-3 grid grid-cols-4 gap-2">
                {[...new Set([total, Math.ceil(total / 5) * 5, Math.ceil(total / 10) * 10, Math.ceil(total / 50) * 50, 100, 200])]
                  .filter((v) => v >= total)
                  .slice(0, 4)
                  .map((v) => (
                    <button key={v} type="button" onClick={() => setTendered(String(v))} className="btn-secondary num">
                      {v.toFixed(v % 1 ? 2 : 0)}
                    </button>
                  ))}
              </div>
              {tendered && cashChange(total, parseAmount(tendered)) != null && (
                <p className="notice-success mb-3 px-3 py-2 text-lg font-bold">
                  {t.change}: <span className="num">{fmtAED(cashChange(total, parseAmount(tendered)), locale)}</span>
                </p>
              )}
            </>
          )}
          {paying === "card" && <p className="muted mb-3">{t.cardHint}</p>}
          {paying === "split" && (
            <>
              <label className="block">
                <span className="label">{t.cashPart}</span>
                <input value={splitCash} onChange={(e) => setSplitCash(e.target.value)} inputMode="decimal" className="input num mb-2 text-2xl font-bold" autoFocus />
              </label>
              {Number(splitCash) > 0 && Number(splitCash) < total && (
                <p className="mb-3 text-lg font-bold">
                  {t.card}: <span className="num">{fmtAED(total - Number(splitCash), locale)}</span>
                </p>
              )}
            </>
          )}
          {drawOn && total > drawMin && (
            <div className="mb-3 space-y-2 rounded-2xl bg-accent-soft p-3">
              <div className="flex items-center gap-2 font-bold">
                <Icon name="gift" className="text-accent-ink" /> {t.drawOffer}
              </div>
              <p className="text-xs text-bean-600">{t.drawOfferHint.replace("{min}", fmtAED(drawMin, locale))}</p>
              <div className="grid grid-cols-2 gap-2">
                <input value={draw.name} onChange={(e) => setDraw({ ...draw, name: e.target.value })} placeholder={t.customerName} className="input" />
                <input value={draw.phone} onChange={(e) => setDraw({ ...draw, phone: e.target.value })} placeholder="05X XXX XXXX" type="tel" inputMode="tel" dir="ltr" className="input num" />
              </div>
              <p className="text-xs text-bean-600">{t.drawPrivacy}</p>
              {drawErr && <p className="notice-danger">{drawErr}</p>}
            </div>
          )}
          {error && <p className="mb-3 notice-danger">{error}</p>}
          <button type="button" className="btn-primary w-full py-4 text-base" disabled={pending} onClick={() => pay(paying)}>
            {pending ? t.saving : t.confirmPayment}
          </button>
        </Sheet>
      )}

      {/* Done */}
      {done && (
        <Sheet onClose={reset} closeLabel={t.close}>
          <div className="text-center">
            <div className="eyebrow">{t.ticket}</div>
            <div className="num text-6xl font-semibold text-accent-ink">#{done.local ? `L${done.order.ticket_no}` : done.order.ticket_no}</div>
            {done.local && <p className="muted mt-1 text-xs">{t.offlineTicketHint}</p>}
            {done.local && <p className="notice-warning mt-3 px-3 py-2 text-sm font-semibold">{t.offlineSaved}</p>}
            {done.change > 0 && (
              <p className="notice-success mt-3 px-3 py-3 text-2xl font-semibold">
                {t.change}: <span className="num">{fmtAED(done.change, locale)}</span>
              </p>
            )}
            {printMsg && <p className="muted mt-2">{printMsg}</p>}
          </div>
          {done.member && <StampDone t={t} locale={locale} member={done.member} placed={done.order.customer ?? null} offline={!!done.local} earn={done.earn ?? 0} />}
          {done.drawn && <p className="notice-success mt-4 px-3 py-3 text-center font-bold">✓ {t.drawEntered}</p>}
          {drawOn && done.order.total > drawMin && !done.drawn && (
            <DrawEntry
              key={done.order.id}
              t={t}
              orderId={done.order.id}
              local={done.local}
              minTotal={drawMin}
              onEntered={releasePrint}
              locale={locale}
              initial={{ name: draw.name || cust.customer_name, phone: draw.phone || cust.customer_phone }}
              firstError={drawErr}
            />
          )}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {printMode === "off" ? (
              // No printer on this device (staff phones): the receipt prints at the till's print station.
              <p className="muted flex items-center justify-center rounded-2xl bg-bean-50 px-2 text-center text-sm">{t.receiptAtCounter}</p>
            ) : printMode === "computer" ? (
              <button type="button" className="btn-secondary py-3" onClick={() => computerPrint(done.order.id, done.local && latest(done.local))}>
                {prefs.auto ? t.printAgain : t.printReceipt}
              </button>
            ) : done.local ? (
              <button type="button" className="btn-secondary py-3" onClick={() => wifiPrint(done.order.id, latest(done.local!)).catch(() => setPrintMsg(t.printFailed))}>
                {t.printReceipt}
              </button>
            ) : (
              <a href={`/receipt/${done.order.id}?print=1`} target="_blank" className="btn-secondary py-3">
                {t.printReceipt}
              </a>
            )}
            <button type="button" className="btn-primary py-3" onClick={reset}>
              {t.newOrder}
            </button>
          </div>
          {printMode === "wifi" && !done.local && (
            <button type="button" className="btn-secondary btn-sm mt-2 w-full" onClick={() => wifiPrint(done.order.id)}>
              <Icon size="sm" name="receipt" /> {t.printAgainWifi}
            </button>
          )}
        </Sheet>
      )}
    </div>
  );
}

/** Optional: the customer gives a name and phone to enter the prize draw. Skipping is just "New order". */
function DrawEntry({ t, orderId, local, minTotal, locale, initial, onEntered, firstError }: { t: Dict; orderId: string; local?: SavedOrder; minTotal: number; locale: Locale; initial: { name: string; phone: string }; onEntered: () => void; firstError?: string | null }) {
  const [open, setOpen] = useState(!!firstError);
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone);
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const [err, setErr] = useState<string | null>(firstError ?? null);

  if (state === "done") {
    return <p className="notice-success mt-4 px-3 py-3 text-center font-bold">✓ {t.drawEntered}</p>;
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-accent-soft px-3 py-3 text-start">
        <Icon size="lg" name="gift" className="shrink-0 text-accent-ink" />
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{t.drawOffer}</span>
          <span className="block text-xs text-bean-600">{t.drawOfferHint.replace("{min}", fmtAED(minTotal, locale))}</span>
        </span>
      </button>
    );
  }
  async function submit() {
    setErr(null);
    setState("saving");
    const res = local ? await drawOffline(local, name, phone) : await enterDraw(orderId, name, phone);
    if (res.ok) {
      setState("done");
      onEntered();
      return;
    }
    setState("idle");
    setErr(explainDraw(res.error, t));
  }
  return (
    <div className="mt-4 space-y-2 rounded-2xl bg-bean-50 p-3">
      <div className="flex items-center gap-2 font-bold">
        <Icon name="gift" className="text-accent-ink" /> {t.prizeDraw}
      </div>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.customerName} className="input" autoFocus />
      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05X XXX XXXX" type="tel" inputMode="tel" dir="ltr" className="input num" />
      <p className="text-xs text-bean-600">{t.drawPrivacy}</p>
      {err && <p className="notice-danger">{err}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
          {t.drawSkip}
        </button>
        <button type="button" className="btn-primary" disabled={state === "saving" || !name.trim() || !phone.trim()} onClick={submit}>
          {state === "saving" ? t.saving : t.drawEnter}
        </button>
      </div>
    </div>
  );
}

function explain(msg: string, t: Dict) {
  if (msg.includes("sold_out")) return `${t.soldOut}: ${msg.split(":").slice(1).join(":").trim()}`;
  if (msg.includes("no_price")) return `${t.noPriceSet}: ${msg.split(":").slice(1).join(":").trim()}`;
  if (msg.includes("payment_mismatch")) return t.paymentMismatch;
  if (msg.includes("item_not_available")) return t.itemNotAvailable;
  if (msg.includes("app_free_")) return t.appRewardRefused;
  if (msg.includes("no_reward") || msg.includes("reward_")) return t.noFreeDrink;
  return `${t.error}: ${msg}`;
}

/** Offline: the draw entry is saved with the order and entered when it is sent. */
async function drawOffline(o: SavedOrder, name: string, phone: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const digits = phone.replace(/\D/g, "").length;
  if (name.trim().length < 2) return { ok: false, error: "draw_bad_name" };
  if (digits < 7 || digits > 15) return { ok: false, error: "draw_bad_phone" };
  const draw = { name: name.trim(), phone: phone.trim() };
  const cur = savedOrders().find((x) => x.ref === o.ref);
  if (!cur) {
    // Sent meanwhile (the connection came back): enter it like a normal order.
    const id = sentOrderId(o.ref);
    return id ? enterDraw(id, name, phone) : { ok: false, error: "order_not_found" };
  }
  const r = cur.receipt;
  updateSaved(o.ref, {
    draw,
    receipt: { ...r, in_draw: true, customer_name: r.customer_name ?? draw.name, customer_phone: draw.phone },
  });
  return { ok: true };
}

function explainDraw(m: string, t: Dict) {
  if (m.includes("draw_bad_phone")) return t.drawBadPhone;
  if (m.includes("draw_bad_name")) return t.drawBadName;
  if (m.includes("draw_already")) return t.drawAlready;
  return `${t.error}: ${m}`;
}
