import "server-only";
import { brand } from "@/lib/design-tokens";
import sharp, { type OverlayOptions } from "sharp";
import { BLUE_CUP, STEEL, WHITE_CUP } from "./card-art";

// Size of the cup pictures in card-art.ts (both the same).
const CUP_W = 208;
const CUP_H = 270;

/**
 * Pictures on the Wallet card, drawn on the server: the cafe icon, and the stamp strip (a row of
 * cups, filled for each stamp). Brand colours from public/icon.svg.
 */
export const BRAND = { bg: brand.espresso, fg: brand.cream, soft: brand.foam };
/** The Wallet card: stainless steel, dark text. */
export const CARD = { bg: "#c4c6cb", fg: "#1c1c24", label: "#4f5260", cupBlue: "#34308f" };

/**
 * Stamp strip: brushed steel with a grid of cups. Each stamp shows the blue CUPS cup, the rest are
 * plain white cups of the same shape and size. width x height at 1x (Apple: 375x123; Google: 1032x336).
 */
export async function stripPng(filled: number, total: number, scale = 2, w = 375, h = 123) {
  total = Math.max(2, Math.min(50, Math.round(total)));
  filled = Math.max(0, Math.min(total, Math.round(filled)));
  const W = Math.round(w * scale);
  const H = Math.round(h * scale);
  const rows = total <= 3 ? 1 : total <= 12 ? 2 : 3;
  const perRow = Math.ceil(total / rows);
  const ratio = CUP_W / CUP_H;
  const padY = H * 0.06;
  const gapY = H * 0.04;
  let cupH = (H - padY * 2 - gapY * (rows - 1)) / rows;
  const gapX = Math.max(W * 0.02, (W * 0.62 - perRow * cupH * ratio) / Math.max(1, perRow - 1));
  if (perRow * cupH * ratio + (perRow - 1) * gapX > W * 0.94) cupH = (W * 0.94 - (perRow - 1) * gapX) / perRow / ratio;
  const ch = Math.max(8, Math.floor(cupH));
  const cw = Math.max(6, Math.round(ch * ratio));
  const [blue, white] = await Promise.all([
    sharp(BLUE_CUP).resize(cw, ch).png().toBuffer(),
    sharp(WHITE_CUP).resize(cw, ch).png().toBuffer(),
  ]);
  const blockH = rows * ch + (rows - 1) * gapY;
  const y0 = (H - blockH) / 2;
  const layers: OverlayOptions[] = [];
  for (let i = 0; i < total; i++) {
    const r = Math.floor(i / perRow);
    const inRow = r === rows - 1 ? total - perRow * (rows - 1) : perRow;
    const col = i % perRow;
    const rowW = inRow * cw + (inRow - 1) * gapX;
    layers.push({ input: i < filled ? blue : white, left: Math.round((W - rowW) / 2 + col * (cw + gapX)), top: Math.round(y0 + r * (ch + gapY)) });
  }
  return sharp(STEEL).resize(W, H, { fit: "cover" }).composite(layers).png().toBuffer();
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
export async function iconPng(px: number, color = CARD.cupBlue) {
  return sharp(Buffer.from(ICON_SVG.replace('fill="#6e4524"', `fill="${color}"`)), { density: 300 }).resize(px, px).png().toBuffer();
}
