import { describe, expect, it } from "vitest";
import { pctTone } from "@/lib/costing";

describe("pctTone (food cost colour on the menu table)", () => {
  it("is green up to 25%, amber up to 35%, red above", () => {
    expect(pctTone(18)).toBe("success");
    expect(pctTone(25)).toBe("success");
    expect(pctTone(30)).toBe("warning");
    expect(pctTone(35)).toBe("warning");
    expect(pctTone(41)).toBe("danger");
  });
  it("has no colour without a value", () => {
    expect(pctTone(null)).toBeUndefined();
  });
});
