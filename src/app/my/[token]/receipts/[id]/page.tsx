import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale } from "@/lib/session";
import { getDict } from "@/lib/i18n";
import { RECEIPT_SELECT, type ReceiptOrder } from "@/lib/receipt";
import ReceiptView from "@/components/receipt-view";
import { Icon } from "@/components/icons";
import { getMe } from "../../../data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Receipt", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** One of the customer's receipts (the same VAT receipt the POS prints). */
export default async function MyReceipt({ params }: { params: Promise<{ token: string; id: string }> }) {
  const [{ token, id }, locale] = await Promise.all([params, getLocale()]);
  const got = await getMe(token);
  if (!got || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = getDict(locale);
  const { data } = await got.db.from("orders").select(RECEIPT_SELECT).eq("id", id).eq("customer_id", got.me.id).maybeSingle();
  if (!data) notFound();
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-6">
      <Link href={`/my/${token}`} className="btn-secondary btn-sm">
        <Icon size="sm" name="chevron" className="rotate-180 rtl:rotate-0" /> {t.myStampCard}
      </Link>
      <ReceiptView o={data as unknown as ReceiptOrder} st={got.settings} />
    </main>
  );
}
