import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { appleReady, walletConfig } from "@/lib/wallet/config";
import { validDevice } from "@/lib/wallet/apple-service";

export const dynamic = "force-dynamic";

/** After a push: which of this iPhone's cards changed since it last asked. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ device: string; passType: string }> }) {
  const { device, passType } = await params;
  const cfg = await walletConfig();
  if (!appleReady(cfg) || passType !== cfg.apple_pass_type_id || !validDevice(device)) return new NextResponse(null, { status: 404 });
  const since = req.nextUrl.searchParams.get("passesUpdatedSince");
  let q = createServiceClient()
    .from("customers")
    .select("id, wallet_changed_at, wallet_registrations!inner(device_id)")
    .eq("wallet_registrations.device_id", device);
  if (since && !Number.isNaN(Date.parse(since))) q = q.gt("wallet_changed_at", since);
  const { data } = await q;
  const rows = (data ?? []) as { id: string; wallet_changed_at: string }[];
  if (!rows.length) return new NextResponse(null, { status: 204 });
  const lastUpdated = rows.map((r) => r.wallet_changed_at).sort().at(-1)!;
  return NextResponse.json({ serialNumbers: rows.map((r) => r.id), lastUpdated });
}
