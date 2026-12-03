import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Ziina online payments (https://docs.ziina.com). The API key stays on the server (Vercel env
 * ZIINA_API_KEY). ZIINA_TEST=true makes test payments: any card works and nothing is charged.
 * A payment is only trusted after asking Ziina for it ourselves; a redirect or a webhook alone
 * is never proof.
 */
const BASE = "https://api-v2.ziina.com/api";

export type ZiinaIntent = {
  id: string;
  amount: number; // fils
  currency_code: string;
  status: "requires_payment_instrument" | "requires_user_action" | "pending" | "completed" | "failed" | "canceled";
  redirect_url?: string;
  /** Ziina's payment box for an iframe on our own page (embedded checkout). */
  embedded_url?: string;
  latest_error?: { message?: string; code?: string } | null;
};

export const ziinaReady = () => !!process.env.ZIINA_API_KEY?.trim();
export const ziinaTest = () => /^(1|true|yes)$/i.test(process.env.ZIINA_TEST ?? "");
/**
 * Show Ziina's payment box inside the table page. Ziina only allows it on domains they approved,
 * so ZIINA_EMBED lists those domains (ZIINA_EMBED=app.cupscafe.ae, comma-separated for more) or
 * is true for every address. On any other address the customer goes to Ziina's own page.
 */
export const ziinaEmbed = (host?: string) => {
  const v = (process.env.ZIINA_EMBED ?? "").trim().toLowerCase();
  if (!v || /^(0|false|no)$/.test(v)) return false;
  if (/^(1|true|yes)$/.test(v)) return true;
  return host === undefined || v.split(/[\s,]+/).includes(host.toLowerCase());
};
/** The payment box's address in the customer's language. */
export const embedSrc = (url: string, locale: "en" | "ar") => {
  const u = new URL(url);
  u.searchParams.set("version", "v1");
  if (locale === "ar") u.searchParams.set("locale", "ar");
  return u.toString();
};
/** Ziina's smallest payment. */
export const ZIINA_MIN_AED = 2;
/** AED to fils, the unit Ziina counts in (100 AED = 10000). */
export const toFils = (aed: number) => Math.round(aed * 100);

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.ZIINA_API_KEY?.trim()}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Ziina ${res.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text) as T;
}

/** A payment page for one order. The customer is sent to redirect_url. */
export function createIntent(p: { aed: number; message: string; successUrl: string; cancelUrl: string; failureUrl: string }) {
  return call<ZiinaIntent>("/payment_intent", {
    method: "POST",
    body: JSON.stringify({
      amount: toFils(p.aed),
      currency_code: "AED",
      message: p.message.slice(0, 120),
      success_url: p.successUrl,
      cancel_url: p.cancelUrl,
      failure_url: p.failureUrl,
      test: ziinaTest(),
      // The page stops working after an hour; an unpaid order expires before then anyway.
      expiry: String(Date.now() + 60 * 60_000),
    }),
  });
}

export const getIntent = (id: string) => call<ZiinaIntent>(`/payment_intent/${encodeURIComponent(id)}`);

/** Tells Ziina where to send payment updates. One URL per Ziina account; a new call replaces it. */
export function registerWebhook(url: string, secret?: string) {
  return call<{ success: boolean; error?: string }>("/webhook", { method: "POST", body: JSON.stringify(secret ? { url, secret } : { url }) });
}

/** Ziina signs each webhook with HMAC-SHA256 of the body (hex) in X-Hmac-Signature, when a secret is set. */
export function validSignature(body: string, signature: string | null, secret: string) {
  if (!signature) return false;
  const want = createHmac("sha256", secret).update(body).digest("hex");
  const a = Buffer.from(want, "utf8");
  const b = Buffer.from(signature.trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Ziina's webhook senders (docs.ziina.com/api-reference/webhook). */
export const ZIINA_IPS = ["3.29.184.186", "3.29.190.95", "20.233.47.127", "13.202.161.181"];
