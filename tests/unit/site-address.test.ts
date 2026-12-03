import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const hdrs = new Map<string, string>();
vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => hdrs.get(k) ?? null }) }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => ({}) }));

const { siteUrl, hereUrl } = await import("@/lib/messaging");
const { ziinaEmbed } = await import("@/lib/ziina");

afterEach(() => {
  vi.unstubAllEnvs();
  hdrs.clear();
});

describe("site address", () => {
  it("new links use the main domain in production, wherever the request came in", async () => {
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "app.cupscafe.ae");
    hdrs.set("host", "cups-app-omega.vercel.app");
    expect(await siteUrl()).toBe("https://app.cupscafe.ae");
    expect(await hereUrl()).toBe("https://cups-app-omega.vercel.app");
  });

  it("SITE_URL wins, and previews keep their own address", async () => {
    hdrs.set("host", "cups-app-git-x.vercel.app");
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "app.cupscafe.ae");
    expect(await siteUrl()).toBe("https://cups-app-git-x.vercel.app");
    vi.stubEnv("SITE_URL", "https://app.cupscafe.ae/");
    expect(await siteUrl()).toBe("https://app.cupscafe.ae");
  });
});

describe("Ziina payment box", () => {
  it("is off unless set, and limited to the listed domains", () => {
    vi.stubEnv("ZIINA_EMBED", "");
    expect(ziinaEmbed("app.cupscafe.ae")).toBe(false);
    vi.stubEnv("ZIINA_EMBED", "true");
    expect(ziinaEmbed("cups-app-omega.vercel.app")).toBe(true);
    vi.stubEnv("ZIINA_EMBED", "app.cupscafe.ae");
    expect(ziinaEmbed("app.cupscafe.ae")).toBe(true);
    expect(ziinaEmbed("cups-app-omega.vercel.app")).toBe(false);
    expect(ziinaEmbed()).toBe(true);
  });
});
