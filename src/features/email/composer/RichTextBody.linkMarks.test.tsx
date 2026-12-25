// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { body, editorWith, LINK_URL, placeCursor } from "./linkEditorKit";

afterEach(cleanup);

const linked = () =>
  waitFor(() => expect(body().querySelector("a")).toHaveAttribute("href", LINK_URL));
const codeText = () => [...body().querySelectorAll("code")].map((c) => c.textContent).join("");

describe("RichTextBody, a link next to code", () => {
  it.each([
    ["inside inline code", "<p>Run <code>abcdef</code> now</p>", 8, "Run abcIntro calldef now"],
    [
      "right after inline code",
      "<p>Run <code>abcdef</code> now</p>",
      11,
      "Run abcdefIntro call now",
    ],
    ["after inline code ending a line", "<p>Run <code>abc</code></p>", 8, "Run abcIntro call"],
  ])("goes in without the code style %s", async (_, html, at, text) => {
    const { editor, insert } = await editorWith(html);
    placeCursor(editor, at);
    insert("Intro call");

    await linked();
    expect(body().textContent).toBe(text);
    expect(body().querySelector("code a, a code")).toBeNull();
    expect(codeText()).not.toContain("Intro");
  });

  it("goes in after text typed with the code style on", async () => {
    const { editor, insert } = await editorWith("<p></p>");
    placeCursor(editor, 1);
    act(() => {
      editor.commands.toggleCode();
      editor.commands.command(({ tr }) => {
        tr.insertText("npm");
        return true;
      });
    });
    insert("Intro call");

    await linked();
    expect(codeText()).toBe("npm");
    expect(body().textContent).toBe("npmIntro call");
  });

  it("goes after a code block, which cannot hold a link", async () => {
    const { editor, insert } = await editorWith("<pre><code>npm i</code></pre><p>After</p>");
    placeCursor(editor, 3);
    insert("Intro call");

    await linked();
    expect(body().querySelector("pre")?.textContent).toBe("npm i");
    expect(body().querySelector("pre + p")?.textContent).toBe("Intro call");
    expect(body().textContent).toBe("npm iIntro callAfter");
  });
});

describe("RichTextBody, two links in a row", () => {
  it("keeps a space between them", async () => {
    const { insert } = await editorWith("<p></p>");
    insert("Intro", 1);
    await linked();
    insert("Intro", 2);

    await waitFor(() => expect(body().textContent).toBe("Intro Intro"));
    expect([...body().querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Intro", "Intro"]);
  });
});
