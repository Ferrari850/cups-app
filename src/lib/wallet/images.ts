import "server-only";
import sharp from "sharp";

/**
 * Pictures on the Wallet card, drawn on the server: the cafe icon, and the stamp strip (a row of
 * cups, filled for each stamp). Brand colours from public/icon.svg.
 */
export const BRAND = { bg: "#6e4524", fg: "#faf6f1", soft: "#e3d0b8" };

const CUP = (x: number, y: number, s: number, filled: boolean) => {
  const k = s / 100;
  const stroke = filled ? BRAND.fg : BRAND.soft;
  return `<g transform="translate(${x},${y}) scale(${k})">
    <path d="M18 30h56v26c0 16-12.5 29-28 29s-28-13-28-29z" fill="${filled ? BRAND.fg : "none"}" stroke="${stroke}" stroke-width="6" stroke-linejoin="round" opacity="${filled ? 1 : 0.55}"/>
    <path d="M74 38h6a11 11 0 0 1 0 22h-7" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" opacity="${filled ? 1 : 0.55}"/>
    ${filled ? `<path d="M34 12c-4 5 4 8 0 14M48 10c-4 5 4 8 0 14M62 12c-4 5 4 8 0 14" fill="none" stroke="${BRAND.soft}" stroke-width="4" stroke-linecap="round"/>` : ""}
  </g>`;
};

/** Stamp strip: width x height at 1x (Apple: 375x123; Google hero: 1032x336). */
export async function stripPng(filled: number, total: number, scale = 2, w = 375, h = 123) {
  total = Math.max(2, Math.min(50, Math.round(total)));
  filled = Math.max(0, Math.min(total, Math.round(filled)));
  const rows = total > 10 ? 2 : 1;
  const perRow = Math.ceil(total / rows);
  const pad = 14;
  const size = Math.min((w - pad * 2) / perRow, (h - pad * 2) / rows);
  const startX = (w - size * perRow) / 2;
  const startY = (h - size * rows) / 2;
  let cups = "";
  for (let i = 0; i < total; i++) {
    const r = Math.floor(i / perRow);
    const col = i % perRow;
    cups += CUP(startX + col * size, startY + r * size, size, i < filled);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}">
    <rect width="${w}" height="${h}" fill="${BRAND.bg}"/>${cups}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// Same as public/icon.svg (kept here so it is part of the server bundle).
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#6e4524"/>
  <path d="M136 200h208v92c0 57-46 104-104 104s-104-47-104-104z" fill="#faf6f1"/>
  <path d="M344 224h22a46 46 0 0 1 0 92h-30" fill="none" stroke="#faf6f1" stroke-width="26" stroke-linecap="round"/>
  <path d="M200 112c-14 18 14 30 0 52M256 104c-14 18 14 30 0 52M312 112c-14 18 14 30 0 52" fill="none" stroke="#e3d0b8" stroke-width="16" stroke-linecap="round"/>
  <rect x="120" y="408" width="272" height="20" rx="10" fill="#e3d0b8"/>
</svg>`;

/** The cafe icon as a square PNG. */
export async function iconPng(px: number) {
  return sharp(Buffer.from(ICON_SVG), { density: 300 }).resize(px, px).png().toBuffer();
}
