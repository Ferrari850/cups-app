import "server-only";
import { createServiceClient } from "./supabase/server";

export type ErrorReport = {
  source: "screen" | "server";
  path: string | null;
  message: string;
  digest?: string | null;
  detail?: Record<string, unknown>;
  userId?: string | null;
};

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : undefined);

/**
 * Record a crash and, when it is new (or still happening after 6 hours), alert the owner in
 * Notifications and on the optional ALERT_WEBHOOK_URL. Never throws: reporting must not crash anything.
 */
export async function reportError(r: ErrorReport) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    const detail = Object.fromEntries(
      Object.entries(r.detail ?? {}).map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 4000) : v]),
    );
    const { data: alerted, error } = await createServiceClient().rpc("report_app_error", {
      p_source: r.source,
      p_path: clip(r.path, 300) ?? null,
      p_message: clip(r.message, 1000) ?? "Unknown error",
      p_digest: clip(r.digest, 100) ?? null,
      p_detail: detail,
      p_user: r.userId ?? null,
    });
    if (error) {
      console.error("[crash-alert] could not record", error.message);
      return;
    }
    if (alerted) await sendWebhook(r);
  } catch (e) {
    console.error("[crash-alert] failed", e);
  }
}

/**
 * Optional outside alert. ALERT_WEBHOOK_URL can be a Slack or Discord incoming webhook, or a
 * Telegram bot URL: https://api.telegram.org/bot<TOKEN>/sendMessage?chat_id=<CHAT_ID>
 */
async function sendWebhook(r: ErrorReport) {
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!url) return;
  const where = r.source === "screen" ? "A screen crashed" : "A server error";
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";
  const text = `Cups: ${where} on ${r.path ?? "?"}\n${(r.message ?? "").slice(0, 500)}${r.digest ? `\nError id: ${r.digest}` : ""}${site ? `\n${site}${r.path ?? ""}` : ""}`;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // Slack and Telegram read "text", Discord reads "content".
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.error("[crash-alert] webhook failed", e);
  }
}
