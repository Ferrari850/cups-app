import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Keeps the design system the only source of visual values. Pages and components must use tokens
 * (text-danger-ink, bg-surface, text-label, z-(--z-overlay), Icon size="sm" …), never raw palette
 * colors, hex codes, pixel font sizes or magic z-indexes. See DESIGN_SYSTEM.md.
 */

const root = join(__dirname, "../../src");
const files: string[] = [];
(function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx|ts)$/.test(name) && !name.endsWith(".d.ts")) files.push(p);
  }
})(root);

// Files that must keep real-world values: thermal receipts print pure black on white, the QR code
// needs a white quiet zone, wallet buttons follow Apple's and Google's own button rules, and the
// token mirror itself.
const allow: Record<string, RegExp> = {
  "components/receipt-view.tsx": /\b(border|text|bg)-(black|white)\b/,
  "components/card-qr.tsx": /\b(bg-white|text-black)\b/,
  // Printed table cards: the QR code needs black on white for every phone camera.
  "app/(print)/tables/print/page.tsx": /\b(bg-white|text-black|border-black)\b/,
  "components/wallet-buttons.tsx": /\b(bg-black|text-white)\b/,
  "lib/design-tokens.ts": /#[0-9a-f]{6}\b/i,
  // Server-drawn Wallet artwork (a copy of public/icon.svg) and the steel card colors.
  "lib/wallet/images.ts": /#[0-9a-f]{6}\b/i,
  // Receipts print on white paper.
  "lib/device-print.ts": /#fff\b/i,
};

const rules: { name: string; re: RegExp }[] = [
  { name: "raw palette color (use success/warning/danger/info/bean/accent tokens)", re: /\b(?:bg|text|border|ring|fill|stroke|from|to|outline|divide|decoration|marker:text)-(?:red|green|amber|yellow|emerald|blue|sky|orange|rose|gray|slate|zinc|stone|neutral|lime|teal|indigo|violet|purple|pink)-\d{2,3}\b/ },
  { name: "black/white (use page, surface, overlay, on-accent, on-status)", re: /\b(?:bg|text|border)-(?:black|white)\b/ },
  { name: "hex color (add a token in styles/tokens.css)", re: /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?!\w)/ },
  { name: "pixel font size (use text-micro … text-figure)", re: /\btext-\[\d+(?:\.\d+)?(?:px|rem)\]/ },
  { name: "fixed z-index (use z-(--z-…))", re: /\bz-\[\d+\]|\bz-(?:20|30|40|50)\b/ },
  { name: "fixed duration (use duration-(--duration-…))", re: /\bduration-\d+\b/ },
];

describe("design tokens only", () => {
  for (const rule of rules) {
    it(`no ${rule.name}`, () => {
      const hits: string[] = [];
      for (const f of files) {
        const rel = relative(root, f).replaceAll("\\", "/");
        readFileSync(f, "utf8")
          .split("\n")
          .forEach((line, i) => {
            const m = line.match(rule.re);
            if (!m) return;
            if (allow[rel]?.test(m[0])) return;
            if (/^\s*(\/\/|\*)/.test(line)) return; // comments
            hits.push(`${rel}:${i + 1}  ${m[0]}`);
          });
      }
      expect(hits).toEqual([]);
    });
  }
});
