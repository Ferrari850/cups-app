# Cups design system and UI/UX standard

**Status: mandatory.** Every new or changed page, module, feature and component follows this document.
`CLAUDE.md` holds the short rules; this is the full standard. If code and this document disagree,
fix the code, or change this document in the same pull request and say why.

The live reference is **/design** in the app (managers; also under Setup in the menu). It is drawn from
the real CSS, so it shows the current state in the current theme and density.

**Brand (Stage 04.1):** light theme = frosted glass floating over a soft pastel sky (warm white at the
top, ice and powder blue below, a lavender hint at the bottom corner), slate text and a slate-blue
accent (#526B8B). Dark theme = espresso and caramel on warm near-black (unchanged). Calm and dense like
Linear, clear like Stripe, fast from the keyboard like Raycast, light like a macOS app, with Apple's touch
targets and Material 3's tones. The logo is the white Arabic "كبز" wordmark on blue (`public/icon.svg`, used as is). No decorative emoji or icon tiles.

## 1. Before you build anything

1. Open `/design` and `src/components/` and list what already does the job. Reuse it; extend it with a
   prop if it nearly fits. A new shared component needs a reason in the pull request.
2. Find the closest existing page (list page, detail page, form, dashboard, POS-style screen) and copy its
   structure.
3. Decide the page's loading, empty, error and success states before writing the happy path.
4. Check who may see it (owner, manager, staff) and keep the server-side check. UI work never changes
   permissions, business logic, database schema or sign-in without the owner's explicit approval.

## 2. Where things live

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
| `src/components/data-grid.tsx` | `DataGrid`: every record list (sort, filter, columns, bulk actions, CSV, inline edit, phone records) |
| `src/components/sheet.tsx`, `form-sheet.tsx` | Dialogs and bottom sheets; new-record forms |
| `src/components/collapsible.tsx` | Sections that fold on phones and never hide content |
| `src/components/charts.tsx` | `BarChart` (mouse, touch and keyboard) |
| `src/components/skeletons.tsx` | `TableSkeleton` and the `skeleton` utility for `loading.tsx` |
| `src/components/submit-button.tsx` | Form submit with spinner, tick, confirm text and `label` for icon buttons |
| `src/components/nav-menu.tsx`, `bottom-nav.tsx`, `command-palette.tsx` | Sidebar, rail, tab bar, breadcrumbs, page finder |
| `src/lib/nav.ts` | Every page, its group, icon and whether staff may see it |
| `src/lib/i18n.ts` | All text, English and Arabic (`t.key`, `localName(row, locale)`) |
| `src/lib/feedback.ts` | `toast()` and `haptic()` |
| `src/lib/use-back-close.ts` | Phone/browser Back closes the open sheet |
| `docs/design-system.md` | Pointer to this file |

## 3. Design tokens

All values live in `src/styles/tokens.css`. Code never uses raw palette colors (`red-700`), hex,
pixel font sizes (`text-[13px]`), fixed z-index (`z-50`) or fixed durations (`duration-200`).
`tests/unit/design-lint.test.ts` fails the build when it finds them. Exceptions with real-world values
(thermal receipts, the QR code, Apple/Google Wallet buttons and server-drawn Wallet images) are listed in
that test.

### Tokens

- **Font**: IBM Plex Sans + IBM Plex Sans Arabic (`--font-sans`). Thermal receipts (`.receipt`) keep their own print font.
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
- **Radius**: `rounded-chip` 8, `rounded-field` 10 (inputs, search), `rounded-control` 12 (buttons),
  `rounded-menu` 14 (dropdowns), `rounded-card` 16, `rounded-side` 18 (floating sidebar), `rounded-panel`
  20 (dialogs), `rounded-sheet` 24 (phone bottom sheets, floating tab bar).
- **Elevation**: `shadow-card` (on the page), `shadow-raised` (menus, toolbars), `shadow-float` (dialogs, sheets),
  `shadow-picked` (selected segment, selected nav item).

### Background and glass (light theme)

- **Background**: one fixed layer (`body::before`, `--app-bg`) behind every page, sidebar, header and tab
  bar. Pastel tokens `--bg-warm-white` #FCFAFB, `--bg-cloud-white` #F5F7FC, `--bg-ice-blue` #E8F1FC,
  `--bg-powder-blue` #D5E5F7, `--bg-sky-blue` #DCEAF9, `--bg-lavender` #E7E6F7. A diagonal on wide screens,
  top-to-bottom on phones and tall windows, a steep diagonal on portrait tablets. Pure CSS, no image, no
  animation. Never give a page its own background. `--app-bg` is `none` in dark mode.
- **Text**: `bean-900` #1E293B primary, `bean-700` #334155 icons, `bean-600` #475569 secondary,
  `bean-500` #566579 muted (the brief's #64748B is 3.7:1 on the powder-blue corner, so muted is one step
  darker to keep 4.5:1). Accent as text uses `accent-ink` #3F5674; `accent` #526B8B is for fills and marks.
  Selected = `bg-selected` (#B5D2F4 at 60 %).
- **Glass strength per layer** (all from tokens, `components.css`):

| Layer | Class | Light theme | Blur |
| --- | --- | --- | --- |
| Header bar | `glass-bar` | white 62 to 48 % | 20 px |
| Desktop sidebar (floats on lg, rail on md) | `glass-side` | white 60 to 40 % | 24 px |
| Phone tab bar (floating) | `glass-tab` | white 80 to 62 % | 24 px |
| Cards | `card` | white 70 to 42 %, lit rim, blue shadow | none (see below) |
| Record lists, tables, inputs | `list`, `rows`, `input` (`bg-surface`) | white 88 % | none |
| Sticky table headers, Save bars | `bg-(--panel-solid)`, `--actions-bg` | white 100 / 90 % | none |
| Menus, dialogs, sheets, palette | `glass-panel` | white 90 % | 24 px |

- **Blur only where it shows**: blur changes nothing over the smooth background, so cards, lists and
  buttons are translucent without `backdrop-filter`; only layers that float over content (header, tab
  bar, sidebar, menus, dialogs) blur. Never add blur to rows, inputs or nested parts.
- **Buttons**: `btn-primary` solid slate-blue gradient with a lit top edge (always the clearest action);
  `btn-secondary` and `chip` are glass buttons (translucent white, white rim, soft shadow, lift 1 px under a
  mouse, press scale on touch); `btn-ghost` and `icon-btn` stay clear until hovered; `btn-danger` glass with
  red text, `btn-danger-solid` for the final step; selected = `seg-on`, `chip-on`, `aria-current` nav items
  (`bg-selected`); disabled and loading as before (`SubmitButton`).
- **Fallbacks**: no backdrop-filter support, `html[data-fx="lite"]` (low-power devices, set automatically)
  or `prefers-reduced-transparency` = solid #F5F7FC bars and white panels. Reduced motion = no lift or
  press motion.
- **Icons**: `--icon-xs` 14, `sm` 16, `md` 20, `lg` 24, `xl` 32.
- **Touch**: `--tap-min` 44px, `--tap-comfort` 48px.
- **Breakpoints**: sm 640, md 768 (rail), lg 1024 (sidebar), xl 1280, 2xl 1536. Page content uses container
  queries (`@2xl`, `@3xl` …) so it adapts to the space it has, not the window.
- **Motion**: `--duration-instant` 75, `fast` 150, `base` 200, `slow` 300; `--ease-out`. Reduced motion turns it off.
- **Layers**: `z-(--z-sticky)`, `nav`, `sheet`, `drawer`, `overlay`, `tip`, `toast`.

### Density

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

Contrast: body and muted text meet 4.5:1 on every surface in both themes (`bean-500` is the lightest
grey allowed for text that must be read; `bean-300/400` are for borders, icons and disabled states only).

## 4. Adaptive layout architecture

One markup for every screen. Never build a separate phone page.

| Width of the window | Navigation | Typical device |
| --- | --- | --- |
| under 768 px | Bottom tab bar + More page | Phones, portrait and landscape small |
| 768 to 1023 px | Icon rail + slide-over menu | iPad portrait, phone landscape, split screen |
| 1024 px and up | Full sidebar (foldable groups) | iPad landscape, laptops, desktops, POS till |

- **Page content adapts with container queries** on `main` (`@xs` 20rem, `@sm`, `@md`, `@xl`, `@2xl`,
  `@3xl` 48rem, `@4xl`, `@6xl`), not the window. A page inside a narrow split screen behaves like a phone.
- **Below a 48rem container**, tables become phone records (title, lead value, sub lines) and two-column
  detail pages stack. From 48rem, priority columns appear; row expand shows the rest.
- **Detail pages**: two columns from `@4xl`, with a sticky aside for summary and actions.
- **Forms**: one column on phones; field pairs use `grid-cols-1 @xs:grid-cols-2` (never a fixed
  `grid-cols-2` for text fields). Inputs in grids get `min-w-0`.
- **Content width**: `PageWidth` keeps reading width sensible on 1920 and 2560 screens; data pages may go
  full width.
- **No horizontal page scroll, ever**, from 320 px up. Long words and numbers wrap
  (`break-words`, `[overflow-wrap:anywhere]`, `min-w-0` on flex children). The only sideways scroll allowed
  is inside a deliberate comparison table or tab strip with `overflow-x-auto`, and it must be obvious.
- **Density by input, not width**: `fine:` / `coarse:` variants (pointer type). A touch laptop gets touch
  sizes; an iPad with a trackpad gets them too (`any-pointer: coarse`).
- **The POS** (`/pos`, bar, kitchen) is a full-screen work surface: big targets, no hover-only actions,
  works offline (`src/lib/offline-orders.ts`, `public/sw.js`). Call it "POS", never "Till", in the UI.

## 5. Components and conventions

| Need | Use | Not |
| --- | --- | --- |
| Page title, back link, main action | `PageHeader` (`subtitle`, `action`) | A hand-made `h1` row |
| A list of records | `DataGrid` with columns (`role`, `priority`, `sort`, `edit`) | Hand-made tables or card lists |
| Small static table | `DataTable` (`tbl tbl-adaptive`, `data-cell=…`) | A second phone version |
| Key numbers | `StatStrip` + `Stat` | Big custom tiles |
| Status | `Badge tone` / `StatusBadge` / `statusTone` | Colored text by hand |
| Messages in a page | `Notice tone` | Raw colored boxes |
| A form field | `<label className="block"><span className="label">…</span><input className="input"/></label>` or `Field` | A label not tied to its field |
| Submit | `SubmitButton` (`confirmText` for destructive, `label` when icon-only) | A plain button without pending state |
| New record | `FormSheet` (full screen on phone, dialog elsewhere) | A new page for a short form |
| Pick or confirm | `Sheet` | `window.confirm` in new code |
| Filters | `FilterChips`, `seg` / `seg-item` | Custom pill rows |
| Chart | `BarChart`, `Meter` with a `label` | Images of charts |
| Folding section | `Collapsible` | Hiding content on phones |
| Feedback after an action | `toast()` + `haptic()` | `alert()` |
| Icons | `Icon` with `size`; every icon-only button has `aria-label` (and `data-tip` for a tooltip) | Emoji as icons |

- Buttons: `btn-primary` (one per view), `btn-secondary`, `btn-ghost`, `btn-danger-solid`, sizes `btn-sm`,
  `btn-lg`, `icon-btn`. All follow density and stay 44 px on touch.
- Numbers, prices, dates and phone numbers get `num` (left to right, lined-up digits, also in Arabic).
- Money via `fmtAED`, dates via `fmtDate` / Dubai helpers in `src/lib/format.ts`, never `toLocaleString` in
  render (it differs between server and phone).
- Floating layers (menus, sheets, palette, toolbars) use `glass-panel` / `glass-bar`; cards use `card`. Never
  invent a new glass recipe in a page: use the classes and tokens above.
- Text on an accent fill is `text-on-accent`; on a solid status fill `text-on-status`.
- Client components never read `window`, `localStorage`, the time or the time zone during the first render;
  do it in `useEffect` so the server and browser render the same HTML.

## 6. Navigation patterns

- Every page is registered once in `src/lib/nav.ts` with its group, icon, keywords and `staff` flag. That one
  entry feeds the sidebar, rail, More page, Ctrl/Cmd+K finder and breadcrumbs.
- Staff see only `staff: true` pages; the server checks the same rule (`getSession`, `requireManager`). Hiding
  a link is never the security check.
- Deep links work: a signed-out visit goes to login with `?next=` and returns (`src/lib/safe-next.ts`).
- Back (phone gesture, Android button, browser) closes an open sheet or palette first (`useBackClose`).
- Detail pages have a back link in `PageHeader`; breadcrumbs show on tablet and desktop.
- Arrows that mean "go" flip in Arabic: `rtl:-scale-x-100` or `rtl:rotate-180`.

## 7. States every screen needs

| State | How |
| --- | --- |
| Loading | A `loading.tsx` next to the page with `TableSkeleton` or `skeleton` blocks of the real layout (no spinners on blank pages, no layout jump when data arrives) |
| Empty | `Empty` with an icon, a one-line reason and the next action |
| Error | Server action returns a message shown in a `Notice` or `toast(…, "error")`; crashes fall to `error.tsx` / crash screen (reported to the owner) |
| Offline | The offline banner shows; saving forms is blocked with a message (`AppRuntime`). Only the POS works offline. Never imply other pages work offline |
| Success | `toast()` after saving, `SubmitButton` tick, or a `notice-success` after a redirect |
| Validation | `required`, `inputMode`, `min`/`max`, `pattern` on fields; server re-checks and returns a readable message in the user's language |
| No permission | Redirect or a clear message; never an empty page |

## 8. Accessibility (WCAG 2.2 AA)

- Every page has one `h1` (visually hidden with `sr-only` if the design has none) and one `main`.
- Every input, select and textarea has a name: a wrapping `label`, `aria-label` or `aria-labelledby`.
  Groups of checkboxes use `role="group"` + `aria-labelledby`.
- Every icon-only button or link has `aria-label`. No interactive element inside another (no links inside
  `summary` or buttons).
- Text contrast at least 4.5:1 (3:1 for large text and UI parts) in both themes.
- Touch targets at least 44 x 44 px on touch screens; inline text links at least 24 px tall.
- Everything works from the keyboard: visible focus ring (`outline-focus`), logical tab order, Escape closes
  sheets, focus stays inside an open sheet and returns to the button that opened it.
- Charts and meters have a `label` and readable values for screen readers.
- Motion respects `prefers-reduced-motion`; glass respects `prefers-reduced-transparency`.
- Never rely on color alone: pair tones with text or an icon.

## 9. Languages and direction

- All visible text comes from `src/lib/i18n.ts`, with both `en` and `ar` keys added together. No hard-coded
  English in components (brand names and technical IDs excepted).
- Use logical properties only: `ms-/me-/ps-/pe-/start-/end-/text-start/text-end`, never `ml-/mr-/left-/right-`
  for layout. Safe areas use `--safe-start` / `--safe-end`.
- Names from the database go through `localName(row, locale)`.
- Check every new screen in Arabic: alignment, icons that point a direction, numbers (`num`), and that
  mixed Arabic/English text reads in the right order.

## 10. Cross-platform rules

- **iPhone / iPad Safari**: inputs stay at 16 px on touch (no zoom); `viewport-fit=cover` with safe-area
  padding on the top bar, tab bar, sheets and POS; dynamic viewport units (`dvh`) for full-height layouts;
  the keyboard resizes content (`interactiveWidget`), and `data-keyboard-hide` hides bars while typing.
- **Android Chrome**: Back closes sheets; the app installs as a PWA (`manifest.ts`, maskable icon).
- **Desktop browsers** (Chrome, Edge, Firefox, Safari): hover is an extra, never the only way to reach an
  action; tooltips via `data-tip`; Ctrl/Cmd+K works.
- **Installed app (PWA)**: service worker in `public/sw.js` (POS offline copy, static files, offline page);
  bump cache names when changing what it stores.
- **Orientation**: portrait and landscape both work; never lock orientation except the POS if asked.
- **Input**: touch, mouse, trackpad, keyboard and pen all work. Swipes always have a button alternative.
- **Files and camera**: uploads accept camera, gallery, drag-drop and paste (reuse `src/app/(app)/invoices/new/uploader.tsx`).
- No new platform-specific dependency without a clear reason.

## 11. Testing before calling it done

A feature is not done because it works on desktop. Before a pull request:

1. `npx tsc --noEmit`, `npx eslint .`, `npx vitest run` (includes the design lint) and `npx next build` pass.
2. Look at the screen (Playwright screenshots or a browser) at least at **320 x 568, 390 x 844,
   768 x 1024, 1024 x 1366 landscape and 1440 x 900**, plus one width in between.
3. Check light and dark, English and Arabic, and the staff role when staff can reach it.
4. No horizontal overflow at any of those sizes; touch targets 44 px on the phone sizes.
5. Run an axe scan on the new page (0 violations) and tab through it with the keyboard.
6. Check its loading, empty, error, offline and success states.
7. If it touches the POS: a full sale, a receipt print path and an offline reload still work.
8. Say in the pull request what was tested in an emulator and what still needs a real device
   (iPhone Safari, iPad, Android, the Windows POS and printer).
