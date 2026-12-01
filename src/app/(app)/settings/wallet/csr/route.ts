import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { walletConfig } from "@/lib/wallet/config";

export const dynamic = "force-dynamic";

/** The request file to upload at Apple (Certificates > Pass Type ID Certificate). Owner only. */
export async function GET() {
  const { isOwner } = await getSession();
  if (!isOwner) return new NextResponse(null, { status: 403 });
  const cfg = await walletConfig(true);
  if (!cfg.apple_csr_pem) return new NextResponse(null, { status: 404 });
  return new NextResponse(cfg.apple_csr_pem, {
    headers: {
      "Content-Type": "application/pkcs10",
      "Content-Disposition": 'attachment; filename="CUPS.certSigningRequest"',
      "Cache-Control": "no-store",
    },
  });
}
