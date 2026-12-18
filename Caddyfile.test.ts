import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { restartErrorBlock, restartPageHtml } from "./caddyRestartPage";

const text = readFileSync("Caddyfile", "utf8");

function vhost(marker: string): string {
  const start = text.indexOf(marker);
  expect(start, `vhost ${marker} not found`).toBeGreaterThanOrEqual(0);
  const next = text.indexOf("\n}", start);
  return text.slice(start, next === -1 ? undefined : next);
}

describe("Caddyfile app vhost", () => {
  const app = vhost("{$APP_DOMAIN} {");

  test("sets HSTS with a one-year max-age", () => {
    expect(app).toMatch(/Strict-Transport-Security "max-age=31536000/);
  });

  test("caps the request body so an unauthenticated flood cannot buffer unbounded bytes", () => {
    expect(app).toMatch(/max_size\s+80MB/);
  });
});

describe("Caddyfile restart page while the app is down", () => {
  const app = vhost("{$APP_DOMAIN} {");
  const errors = restartErrorBlock(app);
  const page = restartPageHtml(app);

  test("catches only the gateway errors a stopped upstream produces", () => {
    expect(errors).toMatch(/^handle_errors 502 503 504 \{/);
  });

  test("serves the page only to page navigations so fetch callers keep a bare 5xx", () => {
    expect(errors).toMatch(/@navigation header Accept \*text\/html\*/);
    expect(errors).toMatch(/handle @navigation \{/);
  });

  test("never lets a browser or proxy cache the outage response", () => {
    expect(errors).toMatch(/header Cache-Control "no-store"/);
  });

  test("answers 503 with a retry hint", () => {
    expect(errors).toMatch(/HTML 503/);
    expect(errors).toMatch(/header Retry-After "5"/);
  });

  test("tells the user the workspace is restarting and their saved work is safe", () => {
    expect(page).toContain("Back in a moment");
    expect(page).toContain("your saved work is safe");
  });

  test("reloads by itself once the health endpoint answers again", () => {
    expect(page).toContain('fetch("/api/health"');
    expect(page).toContain("location.reload()");
  });
});

describe("Caddyfile storage vhost restart page", () => {
  test("leaves the storage host without the app restart page", () => {
    expect(vhost("s3.{$APP_DOMAIN} {")).not.toContain("handle_errors");
  });
});

describe("Caddyfile storage vhost", () => {
  const s3 = vhost("s3.{$APP_DOMAIN} {");

  test("stops MIME sniffing on user-uploaded objects", () => {
    expect(s3).toMatch(/X-Content-Type-Options "nosniff"/);
  });

  test("neutralizes any stored HTML object via a CSP sandbox", () => {
    expect(s3).toMatch(/Content-Security-Policy "sandbox/);
  });

  test("sets HSTS on the storage host too", () => {
    expect(s3).toMatch(/Strict-Transport-Security "max-age=31536000/);
  });

  test("proxies to the Garage S3 API port of the compose garage service", () => {
    expect(s3).toMatch(/reverse_proxy garage:3900\s*$/);
  });
});
