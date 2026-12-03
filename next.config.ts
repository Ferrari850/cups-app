import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      // The offline helper must never be cached, so a fix reaches every device on its next visit.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
      { source: "/offline.html", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      // Apple Pay inside Ziina's payment box needs Ziina's domain file served as plain text.
      { source: "/.well-known/apple-developer-merchantid-domain-association", headers: [{ key: "Content-Type", value: "text/plain" }] },
      { source: "/manifest.webmanifest", headers: [{ key: "Cache-Control", value: "public, max-age=3600" }] },
    ];
  },
};

export default nextConfig;
