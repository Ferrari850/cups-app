import { getLocale } from "@/lib/session";
import { getDict } from "@/lib/i18n";

/** A table link that doesn't exist (an old QR code, or a typo). */
export default async function TableNotFound() {
  const t = getDict(await getLocale());
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <h1 className="h1 mb-2">{t.tqScanToOrder}</h1>
      <p className="notice-info">{t.tmClosed}</p>
    </main>
  );
}
