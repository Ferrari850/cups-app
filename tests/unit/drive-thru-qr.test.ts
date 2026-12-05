import { describe, expect, it } from "vitest";
import { driveChannel, normalizePlate, spotKind } from "@/lib/table-order";
import { forSpot, spotName } from "@/lib/spot-words";
import { dictionaries } from "@/lib/i18n";

const ch = (code: string, o: Partial<{ needs_car: boolean; is_app: boolean; active: boolean }> = {}) => ({
  code,
  needs_car: false,
  is_app: false,
  active: true,
  ...o,
});

describe("drive-thru QR codes", () => {
  it("prices drive-thru orders on the Drive-thru channel", () => {
    expect(driveChannel([ch("walk_in"), ch("car_side", { needs_car: true }), ch("drive_thru", { needs_car: true })])?.code).toBe("drive_thru");
    expect(driveChannel([ch("walk_in"), ch("drive_thru", { needs_car: true, active: false }), ch("car_side", { needs_car: true })])?.code).toBe("car_side");
    expect(driveChannel([ch("walk_in"), ch("talabat", { is_app: true })])).toBeNull();
  });

  it("keeps car plates the way the POS does", () => {
    expect(normalizePlate(" dxb  a 12345 ")).toBe("DXB A 12345");
    expect(normalizePlate("12345")).toBe("12345");
    expect(normalizePlate("أ 1234")).toBe("أ 1234");
    expect(normalizePlate("")).toBeNull();
    expect(normalizePlate("1")).toBeNull();
    expect(normalizePlate("<script>")).toBeNull();
    expect(normalizePlate("x".repeat(20))).toBeNull();
  });

  it("reads the spot kind safely", () => {
    expect(spotKind("drive_thru")).toBe("drive_thru");
    expect(spotKind(undefined)).toBe("table");
    expect(spotKind("anything")).toBe("table");
  });

  it("names the spot and says window instead of counter", () => {
    const { en, ar } = dictionaries;
    expect(spotName(en, "drive_thru", "1")).toBe("Drive-thru 1");
    expect(spotName(en, "table", "5")).toBe("Table 5");
    expect(spotName(ar, "drive_thru", "1")).toBe("درايف ثرو 1");
    const d = forSpot(en, "drive_thru");
    expect(d.tmPayCounter).toBe(en.tdPayCounter);
    expect(d.tqTable.replace("{n}", "2")).toBe("Drive-thru 2");
    expect(forSpot(en, "table")).toBe(en);
  });
});
