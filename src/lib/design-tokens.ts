/**
 * The design tokens that scripts need, mirroring src/styles/tokens.css. Use these instead of
 * writing pixel widths or milliseconds in components, so CSS and JS always agree.
 */
export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 } as const;
export type Breakpoint = keyof typeof breakpoints;

/** A media query for "this wide or wider", e.g. mq("lg"). */
export const mq = (bp: Breakpoint) => `(min-width: ${breakpoints[bp]}px)`;
/** True when the viewport is at least this breakpoint (false on the server). */
export const atLeast = (bp: Breakpoint) => typeof window !== "undefined" && window.matchMedia(mq(bp)).matches;

export const durations = { instant: 75, fast: 150, base: 200, slow: 300 } as const;

export const densities = ["auto", "compact", "standard", "touch"] as const;
export type Density = (typeof densities)[number];

/** Browser bar color per theme (same as --color-page). */
export const themeColors = { light: "#f6f5f3", dark: "#121110" } as const;

/** Brand colors for places CSS can't reach: the app manifest and server-drawn Wallet images. */
export const brand = { espresso: "#6e4524", cream: "#faf6f1", foam: "#e3d0b8" } as const;
