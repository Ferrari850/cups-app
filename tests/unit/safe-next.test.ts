import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("safeNext (deep link back after sign-in)", () => {
  it("keeps paths inside the app, with their query", () => {
    expect(safeNext("/schedule")).toBe("/schedule");
    expect(safeNext("/orders?day=2026-12-01")).toBe("/orders?day=2026-12-01");
    expect(safeNext("/invoices/new")).toBe("/invoices/new");
  });
  it("refuses other sites and odd values", () => {
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("/x\nSet-Cookie")).toBe("/");
    expect(safeNext(undefined)).toBe("/");
    expect(safeNext("/login")).toBe("/");
    expect(safeNext("/api/reports/export")).toBe("/");
  });
});
