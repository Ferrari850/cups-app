import { Icon } from "@/components/icons";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { fmtDay, fmtTime } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import SubmitButton from "@/components/submit-button";
import { deleteEvent } from "../actions";

type Row = { staff_id: string; duty: string | null; seen_at: string | null; profiles: { full_name: string; phone: string | null } | null };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile, t, locale, isManager } = await getSession();
  const [{ data: ev }, { data }] = await Promise.all([
    supabase.from("events").select("*").eq("id", id).single(),
    supabase.from("event_staff").select("staff_id, duty, seen_at, profiles(full_name, phone)").eq("event_id", id),
  ]);
  if (!ev) notFound();
  const staff = (data ?? []) as unknown as Row[];
  if (staff.some((s) => s.staff_id === profile.id && !s.seen_at)) {
    await supabase.rpc("mark_event_seen", { p_event: id });
  }

  return (
    <>
      <PageHeader
        title={ev.title}
        back="/events"
        action={isManager && <Link href={`/events/${id}/edit`} className="btn-secondary btn-sm">{t.edit}</Link>}
      />
      <div className="card mb-4 space-y-1">
        <div className="font-semibold">{fmtDay(ev.starts_at, locale)}</div>
        <div className="num">
          {fmtTime(ev.starts_at, locale)}
          {ev.ends_at && `–${fmtTime(ev.ends_at, locale)}`}
        </div>
        {ev.location && <div className="flex items-center gap-1.5 text-bean-700"><Icon size="sm" name="store" className="text-bean-500" />{ev.location}</div>}
        {ev.guests != null && <div className="flex items-center gap-1.5 text-bean-700"><Icon size="sm" name="users" className="text-bean-500" /><span className="num">{ev.guests}</span> {t.guests}</div>}
        {ev.description && <p className="whitespace-pre-wrap pt-2 text-bean-800">{ev.description}</p>}
      </div>
      <h2 className="eyebrow mb-2.5 px-1">{t.assignedStaff}</h2>
      <ul className="card divide-y divide-line-soft p-0">
        {staff.map((s) => (
          <li key={s.staff_id} className="flex items-center justify-between px-4 py-3">
            <div>
              <div className={s.staff_id === profile.id ? "font-bold" : ""}>{s.profiles?.full_name}</div>
              {s.duty && <div className="muted">{s.duty}</div>}
            </div>
            {isManager && (
              <span className={`badge ${s.seen_at ? "bg-success-muted text-success-ink" : "bg-warning-muted text-warning-ink"}`}>
                {s.seen_at ? `✓ ${t.seen}` : t.notSeen}
              </span>
            )}
          </li>
        ))}
        {staff.length === 0 && <li className="muted px-4 py-3">—</li>}
      </ul>
      {isManager && (
        <form action={deleteEvent} className="mt-6">
          <input type="hidden" name="id" value={id} />
          <SubmitButton className="btn-danger w-full" confirmText={t.areYouSure}>{t.delete}</SubmitButton>
        </form>
      )}
    </>
  );
}
