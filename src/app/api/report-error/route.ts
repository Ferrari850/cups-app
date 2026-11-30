import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/error-report";

/** A screen crashed in someone's browser: record it and alert the owner. Signed-in users only (middleware). */
export async function POST(req: NextRequest) {
  let body: { message?: unknown; path?: unknown; stack?: unknown; digest?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null);
  const userId = await createClient()
    .then((sb) => sb.auth.getClaims())
    .then(({ data }) => data?.claims?.sub ?? null)
    .catch(() => null);
  await reportError({
    source: "screen",
    path: str(body.path, 300),
    message: str(body.message, 1000) ?? "Unknown error",
    digest: str(body.digest, 100),
    userId,
    detail: { stack: str(body.stack, 4000), browser: req.headers.get("user-agent")?.slice(0, 300) ?? null },
  });
  return NextResponse.json({ ok: true });
}
