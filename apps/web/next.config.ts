import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

// The .env lives at the repo root, but Next only reads apps/web/.env. Load the root one too.
for (let dir = process.cwd(); ; dir = dirname(dir)) {
  const candidate = join(dir, ".env");
  if (existsSync(candidate)) { process.loadEnvFile(candidate); break; }
  if (dirname(dir) === dir) break;
}

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https: wss:",
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    "@around-you/api-core", "@around-you/api-client", "@around-you/authentication", "@around-you/camera-engine",
    "@around-you/database", "@around-you/location-engine", "@around-you/navigation-engine", "@around-you/notifications",
    "@around-you/safety-engine", "@around-you/shared-types", "@around-you/ui",
  ],
  serverExternalPackages: ["@node-rs/argon2", "pg"],
  webpack(config, { isServer }) {
    // Native addons must be loaded by Node at runtime, never bundled.
    if (isServer) config.externals = [...(Array.isArray(config.externals) ? config.externals : []), "@node-rs/argon2", "pg", "pg-native"];
    return config;
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};
export default config;
