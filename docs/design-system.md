# Cups design system

One brand on every device: espresso and cream from the Cups cup, on warm greys. Quality bar: the calm
density of Linear, the clarity of Stripe, the keyboard speed of Raycast, Apple's touch targets and
Material 3's state and tone system. Not a copy of any of them.

The live reference is **/design** in the app (managers, also under Setup in the menu). It is drawn
from the real CSS, so it always shows the current state in the current theme and density.

## Where things live

| File | What |
| --- | --- |
| `src/styles/tokens.css` | Every value: colors, type, spacing, radius, elevation, icons, touch targets, density, breakpoints, motion, layers, dark theme |
| `src/styles/base.css` | Page defaults: focus ring, numbers, reduced motion, 16px inputs on touch |
| `src/styles/components.css` | Buttons, inputs, fields, tables (adaptive), cards, badges, notices, chips, menus, segmented switch, skeletons, glass |
| `src/styles/print.css` | Thermal receipts (80 mm) |
| `src/lib/design-tokens.ts` | The tokens scripts need: breakpoints, durations, densities, brand colors |
| `src/components/ui.tsx` | React parts: `PageHeader`, `Panel`, `StatStrip`/`Stat`, `Badge`, `StatusBadge`, `Notice`, `Field`, `FilterChips`, `DataTable`, `Meter`, `BarChart`, `Empty`, `RowLink` |
| `src/components/icons.tsx` | `Icon` with `size="xs|sm|md|lg|xl"` |
| `tests/unit/design-lint.test.ts` | Fails when code uses a raw color, hex, pixel font size, fixed z-index or duration |

## Tokens

- **Brand**: `accent`, `accent-strong`, `accent-soft`, `accent-ink`, `on-accent`. Text on an accent fill is
  always `text-on-accent` (dark text on caramel in dark mode).
- **Surfaces**: `page`, `surface`, `raised`, `sunken`, `line`, `line-soft`, `overlay` + `on-overlay`.
- **Neutrals**: `bean-50 … bean-900`.
- **Semantic**: `success`, `warning`, `danger`, `info`, each with `-soft` (background), `-muted`
  (badge background), `-line` (border), `-ink` (text) and the solid fill. Text on a solid fill: `text-on-status`.
- **Charts**: `chart-1 … chart-5` in series order, `chart-track`.
- **States**: `bg-hover`, `bg-pressed`, `bg-selected`, `outline-focus`; `--state-disabled-opacity`, `--press-scale`.
- **Type** (fluid above body size): `text-micro` 10, `text-2xs` 11, `text-xs` 12, `text-label` 13, `text-sm` 14,
  `text-md` 15, `text-base` 16, `text-lg`/`xl`/`2xl`/`3xl`/`4xl` (grow with the screen), `text-title` (page h1),
  `text-stat`, `text-figure`, `text-fit`.
- **Spacing**: Tailwind's 4px scale plus `--space-gutter`, `--space-stack`, `--space-card`, `--space-section`
  (grow with the screen).
- **Radius**: `rounded-chip`, `rounded-control`, `rounded-card`, `rounded-panel`.
- **Elevation**: `shadow-card` (on the page), `shadow-raised` (menus, toolbars), `shadow-float` (dialogs, sheets),
  `shadow-picked` (selected segment). Glass (`glass-bar`, `glass-panel`) only on floating layers.
- **Icons**: `--icon-xs` 14, `sm` 16, `md` 20, `lg` 24, `xl` 32.
- **Touch**: `--tap-min` 44px, `--tap-comfort` 48px.
- **Breakpoints**: sm 640, md 768 (rail), lg 1024 (sidebar), xl 1280, 2xl 1536. Page content uses container
  queries (`@2xl`, `@3xl` …) so it adapts to the space it has, not the window.
- **Motion**: `--duration-instant` 75, `fast` 150, `base` 200, `slow` 300; `--ease-out`. Reduced motion turns it off.
- **Layers**: `z-(--z-sticky)`, `nav`, `sheet`, `drawer`, `overlay`, `tip`, `toast`.

## Density

`--control-h`, `--control-h-sm`, `--control-px`, `--row-py`, `--cell-py` size every button, input, segment,
row and table cell.

| | Mouse | Finger |
| --- | --- | --- |
| Auto (default) | standard: 36px controls | 44px controls |
| Compact | 32px, tighter rows | 44px (never smaller) |
| Standard | 36px | 44px |
| Touch | 48px | 48px |

People pick it per device in **More > Density** (cookie `density`, set on `<html data-density>` before the first
paint). Any container can set `data-density` too.

## Rules

1. Use tokens and the shared components. No raw palette colors (`red-700`), no hex, no `text-[13px]`,
   no `z-50`, no `duration-200`. The design test enforces it.
2. One markup for every screen. Tables use `DataTable` (`tbl tbl-adaptive`) and mark cells with
   `data-cell="media|title|lead|sub|sub-end|wide"`; on narrow content the same rows become a two-line list.
   Don't write a second phone version.
3. Status always uses a tone: `Badge tone`, `Notice tone`, `text-{tone}-ink`.
4. Every control is at least 44px on a touch screen. Use `btn`, `btn-sm`, `icon-btn`, `seg-item`, `chip`,
   `menu-item`: they already follow the density.
5. Numbers get `num` (left to right, lined-up digits, also in Arabic).
6. Floating layers get glass; content stays solid.
7. Exceptions with real-world values: thermal receipts (pure black on white), the QR code, Apple/Google
   Wallet buttons and server-drawn Wallet images. They are listed in the design test.
