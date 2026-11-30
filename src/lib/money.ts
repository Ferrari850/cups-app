/** Till money helpers: reading what the cashier typed, change and split payments. Amounts in AED. */

export const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Read an amount typed on the till. Accepts "50", "50.5", "50,5" and Arabic digits ("٥٠٫٥").
 * Returns NaN for anything that is not a number.
 */
export function parseAmount(text: string | null | undefined): number {
  const s = String(text ?? "")
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, ".")
    .replace(/\s/g, "");
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return NaN;
  return Number(s);
}

/** Change to give back for a cash payment, or null when the cash given does not cover the total. */
export function cashChange(total: number, given: number): number | null {
  if (!Number.isFinite(given) || r2(given) < r2(total)) return null;
  return r2(given - total) + 0; // never -0
}

/** Cash part + card part for a split payment, or null when the cash part is not between 0 and the total. */
export function splitPayments(total: number, cash: number) {
  const c = r2(Number.isFinite(cash) ? cash : 0);
  if (c <= 0 || c >= r2(total)) return null;
  return [
    { method: "cash" as const, amount: c },
    { method: "card" as const, amount: r2(total - c) },
  ];
}
