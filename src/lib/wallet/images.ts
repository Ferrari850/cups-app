import "server-only";
import { brand } from "@/lib/design-tokens";
import sharp, { type OverlayOptions } from "sharp";
import { BLUE_CUP, STEEL, WHITE_CUP } from "./card-art";
import { LOGO } from "./logo-art";

// Size of the cup pictures in card-art.ts (both the same).
const CUP_W = 208;
const CUP_H = 270;

/**
 * Pictures on the Wallet card, drawn on the server: the cafe logo, and the stamp strip (a row of
 * cups, filled for each stamp).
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

/** The cafe logo (white Arabic wordmark on blue, as the app icon) as a square PNG. */
export async function iconPng(px: number) {
  return sharp(LOGO).resize(px, px).png().toBuffer();
}
