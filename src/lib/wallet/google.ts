import "server-only";
import crypto from "node:crypto";
import { cardText, type WalletCard } from "./card";
import { CARD } from "./images";
import type { GoogleServiceAccount, WalletConfig } from "./config";

/**
 * Google Wallet loyalty card. One class (the cafe's card design) and one object per customer.
 * "Add to Google Wallet" is a signed link that carries the whole card; later changes are sent to
 * Google's Wallet API, which updates the card on the phone.
 */

const API = "https://walletobjects.googleapis.com/walletobjects/v1";

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");
function signJwt(payload: object, sa: GoogleServiceAccount) {
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createSign("RSA-SHA256").update(`${head}.${body}`).sign(sa.private_key);
  return `${head}.${body}.${b64url(sig)}`;
}

let token: { value: string; until: number; email: string } | null = null;
async function accessToken(sa: GoogleServiceAccount) {
  if (token && token.email === sa.client_email && token.until > Date.now() + 60_000) return token.value;
  const now = Math.floor(Date.now() / 1000);
  const assertion = signJwt(
    { iss: sa.client_email, scope: "https://www.googleapis.com/auth/wallet_object.issuer", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 },
    sa,
  );
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(`Google sign-in: ${j.error_description ?? res.status}`);
  token = { value: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000, email: sa.client_email };
  return token.value;
}

async function api(cfg: WalletConfig, method: string, path: string, body?: object) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(cfg.google_service_account!)}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return { ok: res.ok, status: res.status, error: j?.error?.message ?? (res.ok ? null : res.statusText) };
}

const classId = (cfg: WalletConfig) => `${cfg.google_issuer_id}.cups_stamp_card`;
const objectId = (cfg: WalletConfig, customerId: string) => `${cfg.google_issuer_id}.${customerId}`;

/** Creates the cafe's card design at Google (once), or updates it. */
export async function ensureClass(cfg: WalletConfig, cafe: string, base: string) {
  const cls = {
    id: classId(cfg),
    issuerName: cafe,
    // The wide logo takes the place of the small logo and the issuer name, so the header shows the
    // Arabic logo only, without the cafe name written next to it.
    programName: "Stamp card · بطاقة الأختام",
    programLogo: { sourceUri: { uri: `${base}/icon-512.png` } },
    wideProgramLogo: { sourceUri: { uri: `${base}/wallet/logo-wide.png` } },
    hexBackgroundColor: CARD.bg,
    reviewStatus: "UNDER_REVIEW",
    countryCode: "AE",
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
  };
  const got = await api(cfg, "GET", `/loyaltyClass/${encodeURIComponent(cls.id)}`);
  const r = got.ok ? await api(cfg, "PUT", `/loyaltyClass/${encodeURIComponent(cls.id)}`, cls) : await api(cfg, "POST", "/loyaltyClass", cls);
  if (!r.ok) throw new Error(`Google Wallet: ${r.error}`);
}

export function googleObject(card: WalletCard, cfg: WalletConfig, base: string) {
  const tx = cardText(card.locale);
  const lang = card.locale === "ar" ? "ar" : "en";
  const text = (v: string) => ({ defaultValue: { language: lang, value: v } });
  const modules: { id: string; header: string; body: string }[] = [{ id: "how", header: tx.how, body: tx.howText(card.perReward) }];
  if (card.giftUntil) modules.unshift({ id: "gift", header: tx.gift, body: tx.giftValue(card.giftUntil) });
  if (card.message) modules.unshift({ id: "news", header: tx.news, body: card.message });
  return {
    id: objectId(cfg, card.id),
    classId: classId(cfg),
    state: "ACTIVE",
    accountId: `•••${card.phoneEnd}`,
    accountName: card.name || `•••${card.phoneEnd}`,
    loyaltyPoints: { label: tx.stamps, balance: { string: `${card.cardStamps} / ${card.perReward}` } },
    secondaryLoyaltyPoints: { label: tx.free, balance: { int: card.freeDrinks } },
    heroImage: {
      sourceUri: { uri: `${base}/api/wallet/strip/${card.cardStamps}/${card.perReward}` },
      contentDescription: text(`${card.cardStamps} / ${card.perReward}`),
    },
    textModulesData: modules,
    linksModuleData: { uris: [{ id: "my", uri: card.link, description: tx.link }] },
  };
}

/** The "Add to Google Wallet" link for one customer. */
export function saveUrl(card: WalletCard, cfg: WalletConfig, base: string) {
  const sa = cfg.google_service_account!;
  const jwt = signJwt(
    { iss: sa.client_email, aud: "google", typ: "savetowallet", origins: [base], payload: { loyaltyObjects: [googleObject(card, cfg, base)] } },
    sa,
  );
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

/** Sends the new card to Google. A card the customer never saved is "not found": nothing to do. */
export async function updateGoogle(card: WalletCard, cfg: WalletConfig, base: string, notify?: string) {
  const obj = googleObject(card, cfg, base);
  const r = await api(cfg, "PUT", `/loyaltyObject/${encodeURIComponent(obj.id)}`, obj);
  if (r.status === 404) return "missing" as const;
  if (!r.ok) throw new Error(`Google Wallet ${r.status}: ${r.error}`);
  if (notify) {
    await api(cfg, "POST", `/loyaltyObject/${encodeURIComponent(obj.id)}/addMessage`, {
      message: { id: `m${Date.now()}`, header: card.cafe, body: notify, messageType: "TEXT_AND_NOTIFY" },
    });
  }
  return "updated" as const;
}

/** Checks a service account key file someone uploaded. */
export function parseServiceAccount(text: string): GoogleServiceAccount | null {
  try {
    const j = JSON.parse(text) as Partial<GoogleServiceAccount> & { type?: string };
    if (j.client_email && j.private_key?.includes("PRIVATE KEY")) return { client_email: j.client_email, private_key: j.private_key };
  } catch {}
  return null;
}
