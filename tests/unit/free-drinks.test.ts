import { describe, expect, it } from "vitest";
import { freeDrinkRows } from "@/lib/reports";

describe("freeDrinkRows", () => {
  it("joins the stamp card across channels and keeps each app's reward apart", () => {
    const rows = freeDrinkRows([
      { kind: "app", code: "beanz", name: "Beanz", name_ar: "بينز", qty: 2, cost: 7.6 },
      { kind: "stamp", code: "walk_in", name: "Walk-in", name_ar: null, qty: 3, cost: 9 },
      { kind: "stamp", code: "drive_thru", name: "Drive-thru", name_ar: null, qty: 1, cost: 3 },
    ]);
    expect(rows).toEqual([
      { key: "app:beanz", kind: "app", name: "Beanz", name_ar: "بينز", qty: 2, cost: 7.6 },
      { key: "stamp", kind: "stamp", name: "Walk-in", name_ar: null, qty: 4, cost: 12 },
    ]);
  });
});
