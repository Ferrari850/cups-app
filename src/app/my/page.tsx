import type { Metadata } from "next";
import { getLocale } from "@/lib/session";
import { getDict } from "@/lib/i18n";
import LangToggle from "@/components/lang-toggle";
import LinkForm from "./link-form";

export const metadata: Metadata = { title: "Stamp card", robots: { index: false, follow: false } };

/** Customers who lost their link ask for it again by phone. */
export default async function MyStart({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const [locale, sp] = await Promise.all([getLocale(), searchParams]);
  const t = getDict(locale);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-5 py-8">
      <div className="text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" className="mx-auto mb-3 h-14 w-14" />
        <h1 className="h1">{t.myStampCard}</h1>
      </div>
      {sp.deleted ? (
        <p className="card text-center">{t.myDeleted}</p>
      ) : (
        <>
          <p className="muted text-center text-sm">{t.myLinkIntro}</p>
          <LinkForm t={t} />
        </>
      )}
      <div className="text-center">
        <LangToggle locale={locale} label={t.switchLang} />
      </div>
    </main>
  );
}
