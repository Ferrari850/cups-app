/** Wallet on the iPhone reports problems with the card here (shown in Vercel's logs). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { logs?: string[] } | null;
  for (const line of (body?.logs ?? []).slice(0, 20)) console.warn("apple wallet:", String(line).slice(0, 500));
  return new Response(null, { status: 200 });
}
