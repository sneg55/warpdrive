import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/config/env";
import { CSRF_HEADER } from "@/constants/csrf";
import { db } from "@/db/client";
import { CSRF_COOKIE, validateCsrf } from "@/features/auth/csrf";
import { logoutCore } from "@/features/auth/logout";
import { SESSION_COOKIE } from "@/features/auth/session";

const CLEARED_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 0,
} as const;

function signedOut(): NextResponse {
  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(SESSION_COOKIE, "", CLEARED_COOKIE_OPTIONS);
  res.cookies.set(CSRF_COOKIE, "", { ...CLEARED_COOKIE_OPTIONS, httpOnly: false });
  return res;
}

export function GET(): NextResponse {
  return NextResponse.redirect(new URL("/", env.BASE_URL));
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const csrf = validateCsrf({
    cookieToken: req.cookies.get(CSRF_COOKIE)?.value ?? null,
    headerToken: req.headers.get(CSRF_HEADER),
    origin: req.headers.get("origin"),
    host: req.headers.get("host"),
    secFetchSite: req.headers.get("sec-fetch-site"),
  });
  if (!csrf.ok) return new NextResponse("Forbidden", { status: 403 });

  const signal = AbortSignal.timeout(10_000);
  try {
    await logoutCore({ db, sid: req.cookies.get(SESSION_COOKIE)?.value ?? null, signal });
  } catch (e) {
    console.error("[auth/logout] infra error during logout:", e);
  }
  return signedOut();
}
