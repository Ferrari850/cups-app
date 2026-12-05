import Link from "next/link";
import { requireManager } from "@/lib/session";
import { missingTable } from "@/lib/pos";
import { TABLE_ORDER_TTL_MS } from "@/lib/table-order";
import { DbUpdateNeeded } from "@/components/db-update";
import { Badge, Empty, Notice, PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import SubmitButton from "@/components/submit-button";
import { ziinaEmbed, ziinaReady, ziinaTest } from "@/lib/ziina";
import type { Dict } from "@/lib/i18n";
import { spotName } from "@/lib/spot-words";
import type { SpotKind } from "@/lib/table-order";
import { addTables, connectZiinaUpdates, deleteTable, newTableLink, setOnlinePayment, setTableActive, setTableOrdering } from "./actions";

type Row = { id: string; label: string; token: string; active: boolean; sort: number; kind?: string | null };

/** Tables in the cafe and drive-thru spots, each with a QR code customers scan to order (0016, 0023). */
export default async function TablesPage({ searchParams }: { searchParams: Promise<{ error?: string; ziina?: string; kind?: string }> }) {
  const { supabase, t } = await requireManager();
  const sp = await searchParams;
  const since = new Date(Date.now() - TABLE_ORDER_TTL_MS).toISOString();
  const [tables, settings, pending] = await Promise.all([
    supabase.from("dining_tables").select("*").order("sort").order("label"),
    supabase.from("cafe_settings").select("*").maybeSingle(),
    supabase.from("table_orders").select("table_id").eq("status", "pending").gte("created_at", since),
  ]);
  if (missingTable(tables.error) || missingTable(settings.error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  const rows = (tables.data ?? []) as Row[];
  const on = settings.data?.table_ordering !== false;
  const payOn = settings.data?.online_payment !== false;
  const keySet = ziinaReady();
  const waiting = new Map<string, number>();
  for (const p of pending.data ?? []) if (p.table_id) waiting.set(p.table_id, (waiting.get(p.table_id) ?? 0) + 1);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={t.tablesNav}
        back="/more"
        action={
          rows.length > 0 && (
            <Link href="/tables/print" className="btn-secondary btn-sm">
              <Icon name="printer" size="sm" /> {t.tqPrint}
            </Link>
          )
        }
      />
      <p className="muted mb-4 max-w-2xl">{t.tqHint}</p>

      <form action={setTableOrdering} className="card mb-4 flex flex-wrap items-center justify-between gap-3">
        <input type="hidden" name="on" value={on ? "0" : "1"} />
        <div className="flex min-w-0 items-center gap-2">
          {on && <Icon name="check" className="shrink-0 text-success-ink" />}
          <span className={on ? "font-semibold" : "text-bean-700"}>{on ? t.tqOn : t.tqOffNote}</span>
        </div>
        <SubmitButton className={on ? "btn-secondary btn-sm" : "btn-primary btn-sm"}>{on ? t.tqTurnOff : t.tqTurnOn}</SubmitButton>
      </form>

      <section aria-labelledby="ziina-h" className="card mb-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ziina-h" className="h2 flex items-center gap-2"><Icon name="cash" className="text-accent-ink" /> {t.zTitle}</h2>
          {keySet ? (
            ziinaTest() ? <Badge tone="warning" dot>{t.zTestMode}</Badge> : <Badge tone={payOn ? "success" : "neutral"} dot>{payOn ? t.zLive : t.zOff}</Badge>
          ) : (
            <Badge tone="neutral" dot>{t.zNotSet}</Badge>
          )}
        </div>
        <p className="muted text-sm">{t.zHint}</p>
        {keySet && <p className="text-sm">{ziinaEmbed() ? t.zEmbedOn : t.zEmbedOff}</p>}
        {sp.ziina === "connected" && <Notice tone="success">{t.zConnected}</Notice>}
        {sp.ziina === "failed" && <Notice tone="danger">{t.zConnectFailed}</Notice>}
        {!keySet ? (
          <Notice tone="info" title={t.zSetupTitle}>{t.zSetup}</Notice>
        ) : (
          <div className="flex flex-wrap gap-2">
            <form action={setOnlinePayment}>
              <input type="hidden" name="on" value={payOn ? "0" : "1"} />
              <SubmitButton className={payOn ? "btn-secondary btn-sm" : "btn-primary btn-sm"}>{payOn ? t.zTurnOff : t.zTurnOn}</SubmitButton>
            </form>
            <form action={connectZiinaUpdates}>
              <SubmitButton className="btn-secondary btn-sm">{t.zConnect}</SubmitButton>
            </form>
          </div>
        )}
      </section>

      <Spots t={t} kind="table" rows={rows.filter((r) => r.kind !== "drive_thru")} waiting={waiting} duplicate={sp.error === "duplicate" && sp.kind !== "drive_thru"} />
      <Spots t={t} kind="drive_thru" rows={rows.filter((r) => r.kind === "drive_thru")} waiting={waiting} duplicate={sp.error === "duplicate" && sp.kind === "drive_thru"} />
    </div>
  );
}

/** One kind of QR code (tables, or drive-thru spots): add them, and each one's link and actions. */
function Spots({ t, kind, rows, waiting, duplicate }: { t: Dict; kind: SpotKind; rows: Row[]; waiting: Map<string, number>; duplicate: boolean }) {
  const drive = kind === "drive_thru";
  const id = drive ? "drive-h" : "tables-h";
  return (
    <section aria-labelledby={id} className="mb-8">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 id={id} className="h2 flex items-center gap-2">
          <Icon name={drive ? "car" : "qr"} className="text-accent-ink" /> {drive ? t.tdSpots : t.tqTables} · <span className="num">{rows.length}</span>
        </h2>
        {rows.length > 0 && (
          <Link href={`/tables/print?kind=${kind}`} className="btn-ghost btn-sm">
            <Icon name="printer" size="sm" /> {t.tqPrint}
          </Link>
        )}
      </div>
      {drive && <p className="muted mb-3 max-w-2xl px-1 text-sm">{t.tdHint}</p>}
      {duplicate && <Notice tone="warning" className="mb-3">{drive ? t.tdDuplicate : t.tqDuplicate}</Notice>}

      <div className="mb-3 grid grid-cols-1 gap-3 @2xl:grid-cols-2">
        <form action={addTables} className="card flex items-end gap-2">
          <input type="hidden" name="kind" value={kind} />
          <label className="block min-w-0 flex-1">
            <span className="label">{drive ? t.tdAdd : t.tqAddTable}</span>
            <input name="label" required maxLength={20} placeholder={drive ? t.tdName : t.tqTableName} className="input" />
          </label>
          <SubmitButton className="btn-primary">{t.add}</SubmitButton>
        </form>
        <form action={addTables} className="card flex items-end gap-2">
          <input type="hidden" name="kind" value={kind} />
          <label className="block min-w-0 flex-1">
            <span className="label">{drive ? t.tdAddMany : t.tqAddMany}</span>
            <input name="upto" type="number" inputMode="numeric" min={1} max={60} required defaultValue={rows.length ? undefined : drive ? 1 : 10} className="input num" />
          </label>
          <SubmitButton className="btn-secondary">{t.add}</SubmitButton>
        </form>
      </div>

      {rows.length === 0 ? (
        <Empty title={drive ? t.tdNone : t.tqNoTables}>{drive ? t.tdNoneHint : t.tqNoTablesHint}</Empty>
      ) : (
        <ul className="list">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-(--row-py)">
              <div className="flex min-w-0 flex-1 basis-40 items-center gap-2">
                <span className={`font-semibold ${r.active ? "" : "text-bean-500"}`}>{spotName(t, kind, r.label)}</span>
                {!r.active && <Badge>{t.tqTableOff}</Badge>}
                {(waiting.get(r.id) ?? 0) > 0 && <Badge tone="info">{t.tqPending} · <span className="num">{waiting.get(r.id)}</span></Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <a href={`/t/${r.token}`} target="_blank" rel="noopener" className="icon-btn" aria-label={drive ? t.tdOpenLink : t.tqOpenLink} data-tip={drive ? t.tdOpenLink : t.tqOpenLink}>
                  <Icon name="globe" size="sm" />
                </a>
                <form action={setTableActive}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="active" value={r.active ? "0" : "1"} />
                  <SubmitButton className="btn-ghost btn-sm">{r.active ? t.tqTurnOff : t.tqTurnOn}</SubmitButton>
                </form>
                <form action={newTableLink}>
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton className="btn-ghost btn-sm" confirmText={drive ? t.tdNewLinkSure : t.tqNewLinkSure}>{t.tqNewLink}</SubmitButton>
                </form>
                <form action={deleteTable}>
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton className="icon-btn text-danger-ink" confirmText={drive ? t.tdDeleteSure : t.tqDeleteSure} label={t.delete}>
                    <Icon name="trash" size="sm" />
                  </SubmitButton>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
