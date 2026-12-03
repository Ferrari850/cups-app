import "server-only";
import { headers } from "next/headers";
import { createServiceClient } from "./supabase/server";

/**
 * Messages to customers (WhatsApp or SMS). The provider is picked with environment variables in
 * Vercel, so it can be changed without touching the app:
 *
 *   MESSAGE_PROVIDER=twilio      TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
 *                                TWILIO_FROM is "whatsapp:+9714xxxxxxx" for WhatsApp, or a phone
 *                                number / approved sender ID (e.g. CUPS) for SMS.
 *                                WhatsApp needs approved templates for messages the cafe starts:
 *                                TWILIO_TEMPLATE_WELCOME, TWILIO_TEMPLATE_LINK, TWILIO_TEMPLATE_BIRTHDAY
 *                                (Content SIDs, HX...). Variables: {{1}} name, {{2}} link.
 *   MESSAGE_PROVIDER=webhook     MESSAGE_WEBHOOK_URL: the app POSTs {to, kind, text, name, link, locale}
 *                                as JSON (for any other WhatsApp/SMS service, or Make/Zapier).
 *   (not set)                    Nothing is sent. Customers open their page from the QR code at the POS.
 *
 * Every message is logged in customer_messages, and the app sends at most: one welcome, one link
 * every 2 minutes (3 a day), and one birthday message a year.
 */

export type MessageKind = "welcome" | "link" | "birthday";
type Msg = { to: string; kind: MessageKind; name: string | null; link: string; locale: "en" | "ar"; cafe: string };
type Result = { status: "sent" | "skipped" | "failed"; error?: string };

export function messagingReady() {
  const p = process.env.MESSAGE_PROVIDER;
  if (p === "twilio") return !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
  if (p === "webhook") return !!process.env.MESSAGE_WEBHOOK_URL;
  return false;
}

/** The text, in the customer's language. Short, friendly, one link, and how to stop. */
export function messageText(m: Pick<Msg, "kind" | "name" | "link" | "locale" | "cafe">) {
  const hi = m.locale === "ar" ? (m.name ? `أهلاً ${m.name}` : "أهلاً") : m.name ? `Hi ${m.name}` : "Hi";
  if (m.locale === "ar") {
    if (m.kind === "welcome") return `${hi}، أهلاً بك في بطاقة الأختام من ${m.cafe} ☕ كل كوب قهوة بختم. بطاقتك وفواتيرك هنا: ${m.link}`;
    if (m.kind === "link") return `${hi}، هذا رابط بطاقة الأختام من ${m.cafe}: ${m.link}`;
    return `${hi}، كل عام وأنت بخير 🎂 لك مشروب مجاني من ${m.cafe} هذا الأسبوع. فقط أعطِ رقمك عند الطلب. ${m.link}`;
  }
  if (m.kind === "welcome") return `${hi}, welcome to the ${m.cafe} stamp card ☕ Every coffee gets a stamp. Your card and receipts: ${m.link}`;
  if (m.kind === "link") return `${hi}, here is your ${m.cafe} stamp card: ${m.link}`;
  return `${hi}, happy birthday from ${m.cafe} 🎂 A free drink is on us this week. Just give your number when you order. ${m.link}`;
}

async function viaTwilio(m: Msg): Promise<Result> {
  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const from = process.env.TWILIO_FROM!;
  const whatsapp = from.startsWith("whatsapp:");
  const body = new URLSearchParams({ From: from, To: `${whatsapp ? "whatsapp:" : ""}+${m.to}` });
  const template = process.env[`TWILIO_TEMPLATE_${m.kind.toUpperCase()}`];
  if (whatsapp && template) {
    body.set("ContentSid", template);
    body.set("ContentVariables", JSON.stringify({ 1: m.name ?? "", 2: m.link }));
  } else {
    body.set("Body", messageText(m));
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (res.ok) return { status: "sent" };
  const j = (await res.json().catch(() => null)) as { message?: string } | null;
  return { status: "failed", error: `Twilio ${res.status}: ${j?.message ?? res.statusText}` };
}

async function viaWebhook(m: Msg): Promise<Result> {
  const res = await fetch(process.env.MESSAGE_WEBHOOK_URL!, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to: `+${m.to}`, kind: m.kind, text: messageText(m), name: m.name, link: m.link, locale: m.locale }),
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok ? { status: "sent" } : { status: "failed", error: `Webhook ${res.status}` };
}

/** Sends one message and logs it. Never throws: a message that can't go out never stops a sale. */
export async function sendCustomerMessage(customerId: string, m: Msg): Promise<Result> {
  let r: Result;
  try {
    const p = process.env.MESSAGE_PROVIDER;
    r = !messagingReady() ? { status: "skipped", error: "no provider" } : p === "twilio" ? await viaTwilio(m) : await viaWebhook(m);
  } catch (e) {
    r = { status: "failed", error: e instanceof Error ? e.message : String(e) };
  }
  if (r.status !== "skipped") {
    await createServiceClient()
      .from("customer_messages")
      .insert({ customer_id: customerId, kind: m.kind, status: r.status, error: r.error?.slice(0, 300) ?? null })
      .then(() => undefined, () => undefined);
  }
  return r;
}

const trim = (u: string) => u.replace(/\/$/, "");

/** The address of the request being served (the one the visitor or device typed or was given). */
export async function requestUrl() {
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) return `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
  } catch {}
  return null;
}

/**
 * The site's main address, for every new link we hand out (QR cards, messages, wallet cards,
 * Ziina's webhook): SITE_URL if set, else Vercel's production domain (the custom domain
 * app.cupscafe.ae once added), else this request's host. Preview deployments keep their own.
 */
export async function siteUrl() {
  if (process.env.SITE_URL) return trim(process.env.SITE_URL);
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${trim(process.env.VERCEL_PROJECT_PRODUCTION_URL)}`;
  }
  return (await requestUrl()) ?? "http://localhost:3000";
}

/**
 * The address this request came in on, else the main one. For links that must stay where the
 * visitor already is: a Wallet pass keeps the update address it was made with, and a customer
 * paying with Ziina comes back to the same address (their basket and sign-ins live there).
 */
export async function hereUrl() {
  return (await requestUrl()) ?? (await siteUrl());
}

export const customerLink = (base: string, token: string) => `${base}/my/${token}`;
