# Cups: instructions for Claude

## UI/UX standard (mandatory)

Read [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) before building or changing any interface. It is the full
standard; these are the rules that always apply. They cover every feature, page, module and component.

1. **Review first.** Before writing a new interface, check `DESIGN_SYSTEM.md`, the live `/design` page and
   `src/components/`, and list the components you will reuse. Copy the structure of the closest existing page.
2. **Use the design system.** Tokens from `src/styles/tokens.css` and the shared components only. No raw
   colors, hex, pixel font sizes, fixed z-index or durations (`tests/unit/design-lint.test.ts` enforces it).
   No new shared component when an existing one fits.
3. **Every device.** Works on desktop, tablet, iPhone and Android, in portrait and landscape, with touch,
   mouse and keyboard. One markup for all; layouts adapt with container queries. No horizontal overflow from
   320 px up. Touch targets at least 44 px on touch screens.
4. **Themes and languages.** Correct in light and dark. All text in `src/lib/i18n.ts` with English and
   Arabic together; logical properties (`ms-`, `pe-`, `start-`, `text-end`) so Arabic RTL and English LTR
   both work; numbers in `num`.
5. **Accessibility.** WCAG 2.2 AA: one `h1` and `main` per page, every field and icon button named,
   4.5:1 text contrast, visible focus, full keyboard use, reduced motion respected.
6. **States.** Every screen has loading (`loading.tsx` skeleton), empty (`Empty`), error, offline and success
   (`toast`) states.
7. **Permissions and logic stay.** Keep the server-side role checks (`getSession`, `requireManager`) and
   register pages in `src/lib/nav.ts` with the right `staff` flag. UI work never changes business logic,
   database schema, sign-in or permissions without the owner's explicit approval.
8. **Test across sizes.** Before a pull request: `npx tsc --noEmit`, `npx eslint .`, `npx vitest run`,
   `npx next build`, and screenshots at 320, 390, 768, 1024 landscape and 1440 wide plus one width in
   between, in light/dark and English/Arabic. Say what still needs a real device.

**A feature is never complete just because it works on desktop.**

## Other project rules

- The point of sale is called "POS" in the interface, never "Till". Keep the POS, its offline mode,
  receipt printing on the Windows till (Epson ECO250) and the wallet stamp card working.
- Database changes go in `supabase/migrations` and are applied automatically on merge
  (`docs/database-updates.md`).
