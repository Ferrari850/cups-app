import { describe, expect, it } from "vitest";
import { birthdayLabel, daysInMonth, formatPhone, freeDrinks, maskPhone, normalizePhone, stampsFor } from "@/lib/customers";

describe("phone numbers (same cases as public.normalize_phone in 03_customers.test.sql)", () => {
  it.each(["050 123 4567", "+971 50 123 4567", "00971501234567", "501234567", "٠٥٠١٢٣٤٥٦٧", "(050) 123-4567"])("%s is 971501234567", (p) => {
    expect(normalizePhone(p)).toBe("971501234567");
  });
  it("keeps other countries' numbers with their code", () => {
    expect(normalizePhone("+44 7700 900123")).toBe("447700900123");
  });
  it.each(["", "12", "abc", "1234567890123456"])("%s is not a phone", (p) => {
    expect(normalizePhone(p)).toBeNull();
  });
  it("shows and hides numbers", () => {
    expect(formatPhone("971501234567")).toBe("+971 50 123 4567");
    expect(formatPhone("447700900123")).toBe("+447700900123");
    expect(formatPhone("+971501234567")).toBe("+971 50 123 4567");
    expect(maskPhone("971501234567")).toBe("••••••567");
  });
});

describe("stamps for an order", () => {
  const s = { stamp_categories: ["White", "Black Coffee"], double_stamps_on: null };
  it("one per coffee cup, none for food or the free drink", () => {
    expect(
      stampsFor(
        [
          { category: "White", qty: 2 },
          { category: "Black Coffee", qty: 1 },
          { category: "Breakfast", qty: 3 },
          { category: "White", qty: 1, reward: true },
        ],
        s,
        "2026-12-01",
      ),
    ).toBe(3);
  });
  it("double stamps only on the day it is switched on", () => {
    const lines = [{ category: "White", qty: 2 }];
    expect(stampsFor(lines, { ...s, double_stamps_on: "2026-12-01" }, "2026-12-01")).toBe(4);
    expect(stampsFor(lines, { ...s, double_stamps_on: "2026-11-30" }, "2026-12-01")).toBe(2);
  });
  it("free drinks: full cards plus a birthday gift", () => {
    expect(freeDrinks({ free_drinks: 1, birthday_gift: true })).toBe(2);
    expect(freeDrinks({ free_drinks: 0, birthday_gift: false })).toBe(0);
  });
});

describe("birthdays", () => {
  it("day and month only", () => {
    expect(birthdayLabel(3, 12, "en")).toBe("12 March");
    expect(birthdayLabel(null, 12, "en")).toBeNull();
    expect(daysInMonth(2)).toBe(29);
    expect(daysInMonth(4)).toBe(30);
  });
});
