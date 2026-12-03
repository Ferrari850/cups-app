/** UAE VAT. Menu prices include it; costs from invoices exclude it. */
export const VAT = 0.05;

/** Ingredient cost as a share of the selling price before VAT. */
export function costPct(cost: number, sellingInclVat: number | null) {
  if (!sellingInclVat) return null;
  return (cost / (sellingInclVat / (1 + VAT))) * 100;
}

/** The same thresholds as pctColor, as a tone for badges and tables. */
export function pctTone(p: number | null): "success" | "warning" | "danger" | undefined {
  if (p == null) return undefined;
  return p <= 25 ? "success" : p <= 35 ? "warning" : "danger";
}

export function pctColor(p: number | null) {
  if (p == null) return "text-bean-500";
  if (p <= 25) return "text-success-ink";
  if (p <= 35) return "text-warning-ink";
  return "text-danger-ink";
}
