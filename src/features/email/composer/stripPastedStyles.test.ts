// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { stripPastedStyles } from "./stripPastedStyles";

describe("stripPastedStyles", () => {
  it("drops the light-theme text color, font family and size copied off an app page", () => {
    const pasted =
      '<p><span style="color: oklab(0.137 -0.007 -0.035 / 0.8); font-family: inter, sans-serif; font-size: 12px">Shared offer with him</span></p>';
    const out = stripPastedStyles(pasted);
    expect(out).not.toMatch(/color|font-family|font-size|style=/);
    expect(out).toContain("Shared offer with him");
  });

  it("drops background colors", () => {
    const out = stripPastedStyles(
      '<span style="background-color: #fff; background: #000">x</span>',
    );
    expect(out).not.toMatch(/background|style=/);
  });

  it("keeps style properties that carry no theme color or typeface", () => {
    const out = stripPastedStyles('<p style="text-align: center; color: red">x</p>');
    expect(out).toContain("text-align: center");
    expect(out).not.toContain("color");
  });

  it("keeps markup and links intact", () => {
    const out = stripPastedStyles('<p><strong>bold</strong> <a href="https://e.com">link</a></p>');
    expect(out).toBe('<p><strong>bold</strong> <a href="https://e.com">link</a></p>');
  });
});
