import "server-only";
import { createServiceClient } from "../supabase/server";

/**
 * Wallet setup. Stored in public.wallet_config (server only), filled in from Settings > Wallet card.
 * Environment variables, if set in Vercel, take priority (APPLE_PASS_CERT etc.), so a certificate can
 * also be added there.
 */
export type GoogleServiceAccount = { client_email: string; private_key: string };
export type WalletConfig = {
  apple_team_id: string | null;
  apple_pass_type_id: string | null;
  apple_key_pem: string | null;
  apple_csr_pem: string | null;
  apple_cert_pem: string | null;
  apple_wwdr_pem: string | null;
  google_issuer_id: string | null;
  google_service_account: GoogleServiceAccount | null;
  google_class_ready: boolean;
};

const EMPTY: WalletConfig = {
  apple_team_id: null,
  apple_pass_type_id: null,
  apple_key_pem: null,
  apple_csr_pem: null,
  apple_cert_pem: null,
  apple_wwdr_pem: null,
  google_issuer_id: null,
  google_service_account: null,
  google_class_ready: false,
};

/** A PEM from an environment variable: pasted as is, or base64 of the PEM. */
function envPem(name: string) {
  const v = process.env[name]?.trim();
  if (!v) return null;
  if (v.includes("-----BEGIN")) return v.replace(/\\n/g, "\n");
  try {
    return Buffer.from(v, "base64").toString("utf8");
  } catch {
    return null;
  }
}

let cached: { at: number; cfg: WalletConfig } | null = null;

export async function walletConfig(fresh = false): Promise<WalletConfig> {
  if (!fresh && cached && Date.now() - cached.at < 60_000) return cached.cfg;
  const { data } = await createServiceClient().from("wallet_config").select("*").eq("id", 1).maybeSingle();
  const cfg: WalletConfig = { ...EMPTY, ...(data ?? {}) };
  cfg.apple_team_id = process.env.APPLE_TEAM_ID || cfg.apple_team_id;
  cfg.apple_pass_type_id = process.env.APPLE_PASS_TYPE_ID || cfg.apple_pass_type_id;
  cfg.apple_cert_pem = envPem("APPLE_PASS_CERT") ?? cfg.apple_cert_pem;
  cfg.apple_key_pem = envPem("APPLE_PASS_KEY") ?? cfg.apple_key_pem;
  cfg.google_issuer_id = process.env.GOOGLE_WALLET_ISSUER_ID || cfg.google_issuer_id;
  if (process.env.GOOGLE_WALLET_SERVICE_ACCOUNT) {
    try {
      cfg.google_service_account = JSON.parse(process.env.GOOGLE_WALLET_SERVICE_ACCOUNT);
    } catch {}
  }
  cached = { at: Date.now(), cfg };
  return cfg;
}

export function forgetWalletConfig() {
  cached = null;
}

export const appleReady = (c: WalletConfig) =>
  !!(c.apple_team_id && c.apple_pass_type_id && c.apple_key_pem && c.apple_cert_pem && c.apple_wwdr_pem);
export const googleReady = (c: WalletConfig) =>
  !!(c.google_issuer_id && c.google_service_account?.client_email && c.google_service_account?.private_key && c.google_class_ready);

export async function saveWalletConfig(patch: Partial<Omit<WalletConfig, "google_service_account">> & { google_service_account?: GoogleServiceAccount | null }) {
  const { error } = await createServiceClient()
    .from("wallet_config")
    .upsert({ id: 1, ...patch, updated_at: new Date().toISOString() });
  forgetWalletConfig();
  if (error) throw new Error(error.message);
}
