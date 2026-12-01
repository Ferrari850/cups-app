"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getSession } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/messaging";
import { saveWalletConfig, walletConfig } from "@/lib/wallet/config";
import { certInfo, certToPem, fetchWwdr, makeKeyAndCsr } from "@/lib/wallet/apple";
import { ensureClass, parseServiceAccount } from "@/lib/wallet/google";
import { syncWallets, touchAllWalletCards } from "@/lib/wallet/sync";

async function requireOwner() {
  const s = await getSession();
  if (!s.isOwner) redirect("/");
  return s;
}

const back = (q: string): never => {
  revalidatePath("/settings/wallet");
  redirect(`/settings/wallet?${q}`);
};

/** Step 1: Team ID and Pass Type ID, as shown on developer.apple.com. */
export async function saveAppleIds(form: FormData) {
  await requireOwner();
  const team = String(form.get("team") ?? "").trim().toUpperCase();
  const passType = String(form.get("pass_type") ?? "").trim();
  if (!/^[A-Z0-9]{10}$/.test(team)) back("err=team");
  if (!/^pass\.[A-Za-z0-9.-]+$/.test(passType)) back("err=pass_type");
  await saveWalletConfig({ apple_team_id: team, apple_pass_type_id: passType });
  back("ok=ids#apple");
}

/** Step 2: makes the private key (kept on the server) and the request file to upload to Apple. */
export async function makeAppleRequest() {
  await requireOwner();
  const cfg = await walletConfig(true);
  const { keyPem, csrPem } = makeKeyAndCsr(`${cfg.apple_pass_type_id ?? "CUPS"} key`);
  // A new key means any older certificate no longer fits: it is cleared, and a new one is needed.
  await saveWalletConfig({ apple_key_pem: keyPem, apple_csr_pem: csrPem, apple_cert_pem: null });
  back("ok=csr#apple");
}

/** Step 3: the certificate (.cer) Apple gives back. */
export async function uploadAppleCert(form: FormData) {
  await requireOwner();
  const file = form.get("cert");
  if (!(file instanceof File) || !file.size || file.size > 20_000) back("err=cert_file");
  const cfg = await walletConfig(true);
  let pem: string;
  try {
    pem = certToPem(Buffer.from(await (file as File).arrayBuffer()));
  } catch {
    return back("err=cert_file");
  }
  const info = certInfo(pem, cfg.apple_key_pem);
  if (!info.matchesKey) back("err=cert_key");
  if (info.passTypeId && cfg.apple_pass_type_id && info.passTypeId !== cfg.apple_pass_type_id) back("err=cert_type");
  let wwdr = cfg.apple_wwdr_pem;
  if (!wwdr) {
    try {
      wwdr = await fetchWwdr();
    } catch {
      return back("err=wwdr");
    }
  }
  await saveWalletConfig({
    apple_cert_pem: pem,
    apple_wwdr_pem: wwdr,
    apple_pass_type_id: info.passTypeId ?? cfg.apple_pass_type_id,
    apple_team_id: info.teamId ?? cfg.apple_team_id,
  });
  back("ok=cert#apple");
}

/** Google: Issuer ID and the service account key file (JSON). Creates the card design at Google. */
export async function saveGoogle(form: FormData) {
  await requireOwner();
  const issuer = String(form.get("issuer") ?? "").trim();
  if (!/^\d{10,25}$/.test(issuer)) back("err=issuer#google");
  const cfg = await walletConfig(true);
  let sa = cfg.google_service_account;
  const file = form.get("key");
  if (file instanceof File && file.size) {
    sa = file.size < 20_000 ? parseServiceAccount(await file.text()) : null;
    if (!sa) back("err=google_key#google");
  }
  if (!sa) back("err=google_key#google");
  await saveWalletConfig({ google_issuer_id: issuer, google_service_account: sa, google_class_ready: false });
  const { data: s } = await createServiceClient().from("cafe_settings").select("name").maybeSingle();
  try {
    await ensureClass({ ...cfg, google_issuer_id: issuer, google_service_account: sa }, s?.name ?? "CUPS", await siteUrl());
  } catch (e) {
    return back(`err=google_api&detail=${encodeURIComponent(e instanceof Error ? e.message.slice(0, 200) : "")}#google`);
  }
  await saveWalletConfig({ google_class_ready: true });
  back("ok=google#google");
}

/** A message on every Wallet card ("Double stamps today!"). Empty clears it. */
export async function messageAllCards(form: FormData) {
  await requireOwner();
  const text = String(form.get("message") ?? "").trim().slice(0, 140);
  const db = createServiceClient();
  const { data: cur } = await db.from("cafe_settings").select("wallet_message").maybeSingle();
  if (text && text === cur?.wallet_message) back("err=same_msg#message");
  const { error } = await db
    .from("cafe_settings")
    .update({ wallet_message: text || null, wallet_message_at: text ? new Date().toISOString() : null })
    .eq("id", true);
  if (error) back("err=msg#message");
  await touchAllWalletCards();
  const base = await siteUrl();
  after(async () => {
    await syncWallets(base).catch(() => undefined);
  });
  back("ok=msg#message");
}
