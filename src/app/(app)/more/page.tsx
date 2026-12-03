import { getSession } from "@/lib/session";
import { signOut } from "@/lib/actions";
import { navGroups } from "@/lib/nav";
import { MoreMenu } from "@/components/nav-menu";
import LangToggle from "@/components/lang-toggle";
import Link from "next/link";
import { cookies } from "next/headers";
import { DensityPicker, ThemePicker } from "@/components/theme";
import { densities, type Density } from "@/lib/design-tokens";

const densityOf = (v?: string): Density => (densities as readonly string[]).includes(v ?? "") ? (v as Density) : "auto";

export default async function MorePage() {
  const { t, locale, isManager, profile } = await getSession();
  return (
    <>
      <div className="mb-5 flex items-center gap-3">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent text-xl font-bold text-on-accent">
          {profile.full_name.trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="h1 truncate">{profile.full_name}</h1>
          <p className="muted">{t[`role_${profile.role}`]}</p>
        </div>
      </div>
      {/* On tablets and computers the same groups are in the side menu, so only settings show here. */}
      <div className="md:hidden">
        <MoreMenu groups={navGroups(t, isManager)} labels={{ find: t.navFind, noMatch: t.navNoMatch }} />
      </div>
      <h2 className="eyebrow mt-6 mb-2.5 px-1 md:mt-0">{t.appearance}</h2>
      <ThemePicker labels={{ system: t.themeSystem, light: t.themeLight, dark: t.themeDark }} />
      <h2 className="eyebrow mt-6 mb-2.5 px-1">{t.density}</h2>
      <DensityPicker
        initial={densityOf((await cookies()).get("density")?.value)}
        labels={{ auto: t.densityAuto, compact: t.densityCompact, standard: t.densityStandard, touch: t.densityTouch }}
      />
      <p className="field-hint px-1">{t.densityHint}</p>
      {isManager && (
        <Link href="/design" className="mt-6 block rounded-card border border-line bg-surface px-4 py-3 hover:bg-hover">
          <span className="block text-sm font-medium">{t.designSystem}</span>
          <span className="block text-xs text-bean-600">{t.designSystemHint}</span>
        </Link>
      )}
      <div className="mt-6 flex gap-2">
        <LangToggle locale={locale} label={t.switchLang} className="btn-secondary flex-1" />
        <form action={signOut} className="flex-1">
          <button className="btn-danger w-full">{t.signOut}</button>
        </form>
      </div>
    </>
  );
}
