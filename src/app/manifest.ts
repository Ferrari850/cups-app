import { brand } from "@/lib/design-tokens";
import type { MetadataRoute } from "next";

/**
 * Installed app (Add to Home Screen on iPhone/iPad, Install on Android, Chrome and Edge).
 * Opens straight into the app in its own window, in any orientation; opening it again brings the
 * open window forward instead of a second copy. Long-press the icon for the shortcuts.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Cups",
    short_name: "Cups",
    description: "Cafe schedules, events, invoices and costs",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: brand.cream,
    theme_color: brand.espresso,
    categories: ["business", "productivity", "food"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "POS", url: "/pos", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Schedule", short_name: "Schedule", url: "/schedule", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "New invoice", short_name: "Invoice", url: "/invoices/new", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
    launch_handler: { client_mode: "focus-existing" },
  };
}
