import Link from "next/link";
import { requireManager } from "@/lib/session";
import { missingTable } from "@/lib/pos";
import { fmtAED, fmtDate, fmtTime } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import type { Locale } from "@/lib/format";
import { DbUpdateNeeded } from "@/components/db-update";
import { Badge, Empty, Notice, PageHeader, type Tone } from "@/components/ui";
import { Icon } from "@/components/icons";
import SubmitButton from "@/components/submit-button";
import { siteUrl } from "@/lib/messaging";
import { forgetAlias, pairTablet, removeTablet, setRobotAuto } from "./actions";

export const dynamic = "force-dynamic";

type Device = { id: string; name: string; token_hash: string | null; pair_code: string | null; pair_expires: string | null; last_seen_at: string | null; last_error: string | null; app_version: string | null };
type Order = { id: string; channel_id: string; platform_ref: string; status: "review" | "placed" | "ignored"; platform_total: number | null; our_total: number | null; order_id: string | null; handled_by: string | null; cancelled: boolean; created_at: string };
type Alias = { id: string; channel_id: string; kind: "item" | "option" | "note"; source: string; menu_item_id: string | null; option_id: string | null };

const statusTone: Record<Order["status"], Tone> = { review: "warning", placed: "success", ignored: "neutral" };
/** Where the tablet downloads the app (the latest build, attached to the repository's releases). */
const APK_URL = process.env.ROBOT_APK_URL || "https://github.com/Ferrari850/cups-app/releases/latest/download/cups-robot.apk";

/** The robot tablet that enters Talabat, Beanz and Falik orders by itself (migration 0022). */
export default async function RobotPage() {
  const { supabase, t, locale } = await requireManager();
  const [devices, orders, settings, aliases, channels, menu, options] = await Promise.all([
    supabase.from("robot_devices").select("id, name, token_hash, pair_code, pair_expires, last_seen_at, last_error, app_version").order("created_at"),
    supabase.from("delivery_orders").select("id, channel_id, platform_ref, status, platform_total, our_total, order_id, handled_by, cancelled, created_at").order("created_at", { ascending: false }).limit(40),
    supabase.from("cafe_settings").select("robot_auto").maybeSingle(),
    supabase.from("delivery_aliases").select("id, channel_id, kind, source, menu_item_id, option_id").order("source"),
    supabase.from("channels").select("id, name, name_ar"),
    supabase.from("menu_items").select("id, name, name_ar"),
    supabase.from("modifier_options").select("id, name, name_ar"),
  ]);
  if (missingTable(devices.error) || missingTable(orders.error) || missingTable(settings.error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;

  const auto = settings.data?.robot_auto !== false;
  const now = Date.now();
  const chName = new Map((channels.data ?? []).map((c) => [c.id, locale === "ar" && c.name_ar ? c.name_ar : c.name]));
  const named = (rows: { id: string; name: string; name_ar: string | null }[] | null) =>
    new Map((rows ?? []).map((r) => [r.id, locale === "ar" && r.name_ar ? r.name_ar : r.name]));
  const itemName = named(menu.data);
  const optName = named(options.data);
  const devs = (devices.data ?? []) as Device[];
  const site = await siteUrl();

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.robot} back="/more" />
      <p className="muted mb-4 max-w-2xl">{t.drHint}</p>

      <form action={setRobotAuto} className="card mb-4 flex flex-wrap items-center justify-between gap-3">
        <input type="hidden" name="on" value={auto ? "0" : "1"} />
        <div className="flex min-w-0 items-center gap-2">
          {auto && <Icon name="check" className="shrink-0 text-success-ink" />}
          <span className={auto ? "font-semibold" : "text-bean-700"}>{auto ? t.drAutoOn : t.drAutoOff}</span>
        </div>
        <SubmitButton className={auto ? "btn-secondary btn-sm" : "btn-primary btn-sm"}>{auto ? t.drTurnOff : t.drTurnOn}</SubmitButton>
      </form>

      <div className="mb-6 grid grid-cols-1 gap-3 @3xl:grid-cols-2">
        <section aria-labelledby="tablets-h" className="card space-y-3">
          <h2 id="tablets-h" className="h2 flex items-center gap-2"><Icon name="monitor" className="text-accent-ink" /> {t.drTablets}</h2>
          {devs.length === 0 ? (
            <Empty title={t.drNoTablets}>{t.drNoTabletsHint}</Empty>
          ) : (
            <ul className="list">
              {devs.map((d) => (
                <DeviceRow key={d.id} d={d} t={t} locale={locale} now={now} />
              ))}
            </ul>
          )}
          <form action={pairTablet} className="flex items-end gap-2">
            <label className="block min-w-0 flex-1">
              <span className="label">{t.drTabletName}</span>
              <input name="name" maxLength={40} placeholder="Talabat tablet" className="input" />
            </label>
            <SubmitButton className="btn-primary">{t.drPair}</SubmitButton>
          </form>
        </section>

        <section aria-labelledby="setup-h" className="card space-y-3">
          <h2 id="setup-h" className="h2">{t.drSetupTitle}</h2>
          <ol className="list-decimal space-y-1 ps-5 text-sm">
            <li>{t.drStep1}</li>
            <li>
              {t.drStep2} <span className="num select-all font-semibold" dir="ltr">{site}</span>
            </li>
            <li>{t.drStep3}</li>
            <li>{t.drStep4}</li>
            <li>{t.drStep5}</li>
          </ol>
          <a href={APK_URL} className="btn-secondary btn-sm" rel="noopener">
            <Icon name="box" size="sm" /> {t.drDownload}
          </a>
        </section>
      </div>

      <section aria-labelledby="recent-h" className="mb-6">
        <h2 id="recent-h" className="eyebrow mb-2 px-1">{t.drRecent}</h2>
        {(orders.data ?? []).length === 0 ? (
          <Empty title={t.drNoOrders}>{t.drNoOrdersHint}</Empty>
        ) : (
          <ul className="list">
            {((orders.data ?? []) as Order[]).map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-(--row-py)">
                <div className="min-w-0 flex-1 basis-48">
                  <div className="font-semibold">
                    {chName.get(o.channel_id)} <span className="num">#{o.platform_ref}</span>
                  </div>
                  <div className="text-xs text-bean-600">
                    <span className="num">{fmtDate(o.created_at, locale, { day: "numeric", month: "short" })} {fmtTime(o.created_at, locale)}</span>
                    {o.status === "placed" && <> · {o.handled_by ? t.drByStaff : t.drByRobot}</>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {o.cancelled && <Badge tone="danger">{t.drCancelled}</Badge>}
                  <Badge tone={statusTone[o.status]} dot>{t[`drStatus_${o.status}` as keyof Dict]}</Badge>
                  <span className="num w-24 text-end font-semibold">{fmtAED(o.our_total ?? o.platform_total, locale)}</span>
                  {o.order_id ? (
                    <Link href={`/orders/${o.order_id}`} className="icon-btn" aria-label={t.orders} data-tip={t.orders}>
                      <Icon name="chevron" size="sm" className="rtl:rotate-180" />
                    </Link>
                  ) : o.status === "review" ? (
                    <Link href="/pos" className="icon-btn" aria-label={t.till} data-tip={t.till}>
                      <Icon name="cart" size="sm" />
                    </Link>
                  ) : (
                    <span className="inline-block w-(--tap-min)" aria-hidden />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(aliases.data ?? []).length > 0 && (
        <section aria-labelledby="aliases-h">
          <h2 id="aliases-h" className="eyebrow mb-1 px-1">{t.drAliases}</h2>
          <p className="muted mb-2 px-1 text-sm">{t.drAliasesHint}</p>
          <ul className="list">
            {((aliases.data ?? []) as Alias[]).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-(--row-py)">
                <div className="min-w-0 flex-1 basis-48 text-sm">
                  <span className="text-bean-600">{chName.get(a.channel_id)} · </span>
                  <span dir="auto" className="font-semibold">{a.source}</span>
                  <Icon name="chevron" size="xs" className="mx-1 inline rtl:rotate-180" />
                  {a.kind === "item" ? itemName.get(a.menu_item_id ?? "") : a.kind === "option" ? optName.get(a.option_id ?? "") : t.drAsNoteShort}
                </div>
                <form action={forgetAlias}>
                  <input type="hidden" name="id" value={a.id} />
                  <SubmitButton className="btn-ghost btn-sm">{t.drForget}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function DeviceRow({ d, t, locale, now }: { d: Device; t: Dict; locale: Locale; now: number }) {
  const paired = !!d.token_hash;
  const codeLive = !paired && d.pair_code && d.pair_expires && new Date(d.pair_expires).getTime() > now;
  const online = paired && d.last_seen_at && now - new Date(d.last_seen_at).getTime() < 10 * 60_000;
  return (
    <li className="space-y-1 px-4 py-(--row-py)">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 font-semibold">{d.name}</span>
        {paired ? (
          <Badge tone={online ? "success" : "warning"} dot>{online ? t.drOnline : t.drOfflineFor}</Badge>
        ) : (
          <Badge dot>{t.drWaitingPair}</Badge>
        )}
        <form action={removeTablet}>
          <input type="hidden" name="id" value={d.id} />
          <SubmitButton className="icon-btn text-danger-ink" confirmText={t.drRemoveSure} label={t.delete}>
            <Icon name="trash" size="sm" />
          </SubmitButton>
        </form>
      </div>
      {codeLive && (
        <div className="rounded-card bg-accent-soft p-3">
          <div className="label">{t.drCode}</div>
          <div className="num text-3xl font-semibold tracking-widest select-all" dir="ltr">{d.pair_code}</div>
          <p className="text-xs text-bean-600">{t.drCodeHint}</p>
        </div>
      )}
      {paired && d.last_seen_at && (
        <p className="text-xs text-bean-600">
          <span className="num">{t.drLastSeen.replace("{t}", `${fmtDate(d.last_seen_at, locale, { day: "numeric", month: "short" })} ${fmtTime(d.last_seen_at, locale)}`)}</span>
          {d.app_version && <> · v<span className="num">{d.app_version}</span></>}
        </p>
      )}
      {d.last_error && <Notice tone="warning">{t.drProblem.replace("{e}", d.last_error)}</Notice>}
    </li>
  );
}
