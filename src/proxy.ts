import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/config/env";
import { BASE_CSP, CONSENT_PATH, FORM_ACTION, NONCE_HEADER } from "@/constants/securityPolicy";

const CSP_HEADER = "content-security-policy";
const TRAILING_SLASH = /\/$/;

function pagePolicy(pathname: string, nonce: string): string {
  const devEval = env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const onConsentPage = pathname.replace(TRAILING_SLASH, "") === CONSENT_PATH;
  return [
    ...BASE_CSP,
    ...(onConsentPage ? [] : [FORM_ACTION]),
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${devEval}`,
    "worker-src 'self' blob:",
  ].join("; ");
}

export function proxy(req: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = pagePolicy(req.nextUrl.pathname, nonce);
  const headers = new Headers(req.headers);
  headers.set(NONCE_HEADER, nonce);
  headers.set(CSP_HEADER, policy);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set(CSP_HEADER, policy);
  return res;
}

export const config = {
  matcher: [
    {
      source: "/((?!api/|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-action" },
        { type: "header", key: "next-router-prefetch" },
      ],
    },
  ],
};
