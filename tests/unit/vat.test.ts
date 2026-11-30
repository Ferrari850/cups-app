import { describe, expect, it } from "vitest";
import { VAT_RATE, profitAndLoss, validTrn, vat201, vatDueDate, vatPeriodOf, type FinanceReport } from "@/lib/finance";
import { VAT } from "@/lib/costing";

const report = (over: Partial<FinanceReport> = {}): FinanceReport => ({
  sales: { orders: 0, gross: 0, vat: 0 },
  refunds: { orders: 0, gross: 0, vat: 0 },
  cogs: 0,
  cogs_packaging: 0,
  commission: 0,
  uncosted_sales: 0,
  waste: 0,
  by_channel: [],
  by_method: [],
  by_month: [],
  purchases: [],
  pending_invoices: 0,
  expenses: [],
  ...over,
});

const expense = (o: Partial<FinanceReport["expenses"][number]>) => ({
  id: "e", expense_date: "2026-11-01", category: "rent" as const, payee: null, payee_trn: null, reference: null,
  description: null, amount: 0, vat: 0, has_tax_invoice: false, paid_by: null, created_at: "2026-11-01", ...o,
});

describe("UAE VAT rate", () => {
  it("is 5% everywhere in the app", () => {
    expect(VAT_RATE).toBe(0.05);
    expect(VAT).toBe(0.05);
  });
});

describe("VAT 201 return", () => {
  // 1,050 AED of sales incl. VAT = 1,000 net + 50 VAT. One refund of 21 (20 + 1).
  const rep = report({
    sales: { orders: 10, gross: 1050, vat: 50 },
    refunds: { orders: 1, gross: 21, vat: 1 },
    purchases: [
      { id: "p1", status: "confirmed", supplier: "Al Rawabi", supplier_trn: "100123456700003", invoice_number: "A1", date: "2026-11-02", net: 200, vat: 10, total: 210 },
      { id: "p2", status: "confirmed", supplier: "Market", supplier_trn: null, invoice_number: null, date: "2026-11-03", net: 50, vat: 0, total: 50 },
    ],
    expenses: [
      expense({ id: "e1", category: "rent", amount: 3000, vat: 150, has_tax_invoice: true }),
      expense({ id: "e2", category: "maintenance", amount: 100, vat: 5, has_tax_invoice: false }),
    ],
  });
  const r = vat201(rep, { trn: "100000000000003", vat_emirate: "dubai" });

  it("puts net sales less refunds in the cafe's emirate (box 1b Dubai)", () => {
    const dubai = r.box1.find((b) => b.emirate === "dubai")!;
    expect(dubai.box).toBe("1b");
    expect(dubai.amount).toBe(980);
    expect(dubai.vat).toBe(49);
    expect(r.box1.filter((b) => b.emirate !== "dubai").every((b) => b.amount === 0 && b.vat === 0)).toBe(true);
  });

  it("only reclaims VAT shown on a tax invoice (box 9)", () => {
    // purchase p1 (200 + 10) and rent (3000 + 150); not the no-VAT purchase, not the expense without a tax invoice
    expect(r.box9.amount).toBe(3200);
    expect(r.box9.vat).toBe(160);
  });

  it("works out VAT payable = output VAT - recoverable VAT", () => {
    expect(r.box8.vat).toBe(49);
    expect(r.box12).toBe(49);
    expect(r.box13).toBe(160);
    expect(r.box14).toBe(-111);
  });

  it("flags what to check before filing", () => {
    expect(r.purchasesNoVat).toBe(1);
    expect(r.expensesNoInvoice).toBe(1);
    expect(r.purchasesNoTrn).toBe(0);
  });

  it("uses the emirate from settings", () => {
    const sharjah = vat201(rep, { trn: null, vat_emirate: "sharjah" });
    expect(sharjah.box1.find((b) => b.emirate === "sharjah")!.vat).toBe(49);
    expect(sharjah.box1.find((b) => b.emirate === "dubai")!.vat).toBe(0);
  });
});

describe("profit and loss", () => {
  it("removes VAT from sales and refunds, and counts unreclaimable VAT as a cost", () => {
    const pl = profitAndLoss(report({
      sales: { orders: 10, gross: 1050, vat: 50 },
      refunds: { orders: 1, gross: 21, vat: 1 },
      cogs: 300,
      cogs_packaging: 40,
      commission: 25,
      waste: 5,
      expenses: [
        expense({ id: "e1", category: "rent", amount: 400, vat: 20, has_tax_invoice: true }),
        expense({ id: "e2", category: "maintenance", amount: 100, vat: 5, has_tax_invoice: false }),
      ],
    }));
    expect(pl.salesNet).toBe(1000);
    expect(pl.refundsNet).toBe(20);
    expect(pl.revenue).toBe(980);
    expect(pl.grossProfit).toBe(680);
    expect(pl.cogsIngredients).toBe(260);
    expect(pl.cogsPackaging).toBe(40);
    expect(pl.platform).toBe(25);
    expect(pl.platformIsEstimate).toBe(true);
    // rent 400 (VAT reclaimed) + maintenance 105 (VAT not reclaimable) + platform 25 + waste 5
    expect(pl.opexTotal).toBe(535);
    expect(pl.netProfit).toBe(145);
  });

  it("uses the platform's own statements instead of the commission estimate once entered", () => {
    const pl = profitAndLoss(report({
      sales: { orders: 1, gross: 105, vat: 5 },
      commission: 25,
      expenses: [expense({ id: "t", category: "platform_fees", amount: 30, vat: 1.5, has_tax_invoice: true })],
    }));
    expect(pl.platformIsEstimate).toBe(false);
    expect(pl.platform).toBe(30);
  });

  it("has no margin when there is no revenue", () => {
    expect(profitAndLoss(report()).grossMargin).toBeNull();
  });
});

describe("VAT periods", () => {
  it("finds the quarter, including quarters that cross the new year", () => {
    expect(vatPeriodOf("2026-11-30", { trn: null, vat_period: "quarterly", vat_first_month: 1 })).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(vatPeriodOf("2026-01-15", { trn: null, vat_period: "quarterly", vat_first_month: 2 })).toEqual({ from: "2025-11-01", to: "2026-01-31" });
    expect(vatPeriodOf("2026-02-10", { trn: null, vat_period: "monthly" })).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });

  it("is due 28 days after the period ends", () => {
    expect(vatDueDate("2026-12-31")).toBe("2027-01-28");
  });

  it("accepts a 15-digit TRN only", () => {
    expect(validTrn("100-1234-5670-0003")).toBe(true);
    expect(validTrn("10012345")).toBe(false);
    expect(validTrn(null)).toBe(false);
  });
});
