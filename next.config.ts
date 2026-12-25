import type { NextConfig } from "next";

export const CONSENT_PATH = "/oauth/authorize/consent";

const PUBLIC_BOOKING_PAGES = "/:page(book|booking)/:token*";

const ALL_OTHER_ROUTES = "/((?!oauth/authorize/consent/?$|book/|booking/).*)";

const BASE_CSP = ["frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'"];

const FORM_ACTION = "form-action 'self'";

function securityHeaders(
  directives: string[],
  referrerPolicy = "strict-origin-when-cross-origin",
): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: directives.join("; ") },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: referrerPolicy },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ];
}

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "pg-boss", "@xdevplatform/chat-xdk-server", "juicebox-sdk"],
  headers() {
    return Promise.resolve([
      { source: CONSENT_PATH, headers: securityHeaders(BASE_CSP) },
      {
        source: PUBLIC_BOOKING_PAGES,
        headers: [
          ...securityHeaders([...BASE_CSP, FORM_ACTION], "no-referrer"),
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
      { source: ALL_OTHER_ROUTES, headers: securityHeaders([...BASE_CSP, FORM_ACTION]) },
    ]);
  },
  poweredByHeader: false,
  reactCompiler: true,
  experimental: {
    optimizePackageImports: ["lucide-react"],
    serverActions: { bodySizeLimit: "64mb" },
  },
};

export default nextConfig;
