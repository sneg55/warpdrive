import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import nextConfig, { CONSENT_PATH } from "../next.config";
import { config, proxy } from "./proxy";

const ORIGIN = "https://app.example.com";

function visit(path: string) {
  const res = proxy(new NextRequest(`${ORIGIN}${path}`));
  const csp = res.headers.get("content-security-policy") ?? "";
  const nonce = /script-src [^;]*'nonce-([^']+)'/.exec(csp)?.[1];
  return { res, csp, nonce };
}

const matches = (path: string, headers: Record<string, string> = {}) =>
  unstable_doesMiddlewareMatch({ config, nextConfig, url: `${ORIGIN}${path}`, headers });

describe("script policy", () => {
  it("runs only scripts that carry the nonce of this response", () => {
    const { csp, nonce } = visit("/deals");
    expect(nonce).toMatch(/^[A-Za-z0-9+/=]{20,}$/);
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it("uses a new nonce for every request", () => {
    expect(visit("/deals").nonce).not.toBe(visit("/deals").nonce);
  });

  it("hands the renderer the same nonce", () => {
    const { res, csp, nonce } = visit("/deals");
    expect(res.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
  });

  it("adds to the static policy of next.config and drops none of it", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const staticPolicy = (onConsentPage: boolean) =>
      rules
        .find((rule) => (rule.source === CONSENT_PATH) === onConsentPage)
        ?.headers.find((header) => header.key === "Content-Security-Policy")?.value;

    expect(staticPolicy(false)).toContain("form-action 'self'");
    expect(staticPolicy(true)).not.toContain("form-action");
    expect(visit("/deals").csp.startsWith(`${staticPolicy(false)}; script-src `)).toBe(true);
    for (const path of [CONSENT_PATH, `${CONSENT_PATH}/`]) {
      expect(visit(path).csp.startsWith(`${staticPolicy(true)}; script-src `)).toBe(true);
    }
  });

  it("lets session replay start its blob worker", () => {
    expect(visit("/deals").csp).toContain("worker-src 'self' blob:");
  });
});

describe("proxy matcher", () => {
  it("covers pages", () => {
    for (const path of ["/", "/login", "/deals", CONSENT_PATH]) expect(matches(path)).toBe(true);
  });

  it("skips the API and static files", () => {
    for (const path of ["/api/mcp", "/_next/static/chunks/a.js", "/favicon.ico"]) {
      expect(matches(path)).toBe(false);
    }
  });

  it("skips server actions, whose large uploads a proxy would cut off", () => {
    expect(matches("/settings/import", { "next-action": "abc" })).toBe(false);
  });

  it("skips in-app prefetches, which fetch data and not a document", () => {
    expect(matches("/deals", { "next-router-prefetch": "1" })).toBe(false);
  });

  it("covers a document the browser prefetches, since it is shown later as is", () => {
    expect(matches("/deals", { purpose: "prefetch" })).toBe(true);
  });
});
