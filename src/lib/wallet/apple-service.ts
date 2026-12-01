import "server-only";
import { createServiceClient } from "../supabase/server";
import { appleReady, walletConfig } from "./config";

/**
 * Apple's pass web service (Wallet on the iPhone calls it). Auth: "ApplePass <authenticationToken>",
 * which is the customer's private link token, for the card whose serial number is the customer id.
 */
export async function checkPass(req: Request, passType: string, serial: string) {
  const cfg = await walletConfig();
  if (!appleReady(cfg) || passType !== cfg.apple_pass_type_id) return null;
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("ApplePass ") ? auth.slice(10).trim() : "";
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token) || !/^[0-9a-f-]{36}$/i.test(serial)) return null;
  const { data } = await createServiceClient().from("customers").select("id, link_token").eq("id", serial).maybeSingle();
  if (!data || data.link_token !== token) return null;
  return { cfg, token, customerId: data.id as string };
}

export const validDevice = (d: string) => /^[A-Za-z0-9._-]{1,200}$/.test(d);
