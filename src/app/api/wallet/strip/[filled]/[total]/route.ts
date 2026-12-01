import { stripPng } from "@/lib/wallet/images";

export const runtime = "nodejs";

/** The row of cups on a Google Wallet card (Google fetches it by this address). Same picture for everyone. */
export async function GET(_req: Request, { params }: { params: Promise<{ filled: string; total: string }> }) {
  const { filled, total } = await params;
  const f = Number(filled);
  const t = Number(total);
  if (!Number.isInteger(f) || !Number.isInteger(t) || t < 2 || t > 50 || f < 0 || f > t) return new Response("bad", { status: 400 });
  const png = await stripPng(f, t, 1, 1032, 336);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, immutable" } });
}
