import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkPass, validDevice } from "@/lib/wallet/apple-service";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ device: string; passType: string; serial: string }> };

/** An iPhone added the card: remember where to send its updates. */
export async function POST(req: Request, { params }: P) {
  const { device, passType, serial } = await params;
  const ok = await checkPass(req, passType, serial);
  if (!ok || !validDevice(device)) return new NextResponse(null, { status: 401 });
  const body = (await req.json().catch(() => null)) as { pushToken?: string } | null;
  const pushToken = body?.pushToken;
  if (!pushToken || !/^[A-Za-z0-9]{10,200}$/.test(pushToken)) return new NextResponse(null, { status: 400 });
  const db = createServiceClient();
  const { data: had } = await db.from("wallet_registrations").select("device_id").eq("device_id", device).eq("customer_id", ok.customerId).maybeSingle();
  await db.from("wallet_registrations").upsert({ device_id: device, customer_id: ok.customerId, push_token: pushToken });
  return new NextResponse(null, { status: had ? 200 : 201 });
}

/** The card was removed from that iPhone. */
export async function DELETE(req: Request, { params }: P) {
  const { device, passType, serial } = await params;
  const ok = await checkPass(req, passType, serial);
  if (!ok) return new NextResponse(null, { status: 401 });
  await createServiceClient().from("wallet_registrations").delete().eq("device_id", device).eq("customer_id", ok.customerId);
  return new NextResponse(null, { status: 200 });
}
