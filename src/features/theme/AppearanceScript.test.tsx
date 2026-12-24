// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppearanceScript } from "./AppearanceScript";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AppearanceScript", () => {
  it("carries the page nonce so the script policy lets it run", () => {
    vi.stubGlobal("window", undefined);
    expect(renderToStaticMarkup(<AppearanceScript html="1" nonce="abc" />)).toBe(
      '<script nonce="abc">1</script>',
    );
  });

  it("renders the inline script during server rendering", () => {
    vi.stubGlobal("window", undefined);
    expect(renderToStaticMarkup(<AppearanceScript html="window.__appearance=1" />)).toBe(
      "<script>window.__appearance=1</script>",
    );
  });

  it("renders nothing on the client", () => {
    expect(renderToStaticMarkup(<AppearanceScript html="window.__appearance=1" />)).toBe("");
  });
});
