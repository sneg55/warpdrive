// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { body, editorWith, LINK_URL, onChange, placeCursor } from "./linkEditorKit";
import { RichTextBody } from "./RichTextBody";

afterEach(cleanup);

describe("RichTextBody, inserting a link", () => {
  it("puts a link at the cursor and keeps the rest", async () => {
    const { editor, insert } = await editorWith("<p>Book here: thanks</p><p>Nick</p>");
    placeCursor(editor, 12);
    insert("Intro call");

    await waitFor(() => expect(body().querySelector("a")).not.toBeNull());
    expect(body().querySelector("a")).toHaveAttribute("href", LINK_URL);
    expect(body().querySelector("a")).toHaveTextContent("Intro call");
    expect(body().textContent).toBe("Book here: Intro callthanksNick");
    expect(body().querySelectorAll("p")).toHaveLength(2);
  });

  it("leaves what is typed next outside the link", async () => {
    const { editor, insert } = await editorWith("<p></p>");
    insert("Intro call");
    await waitFor(() => expect(body().querySelector("a")).not.toBeNull());
    act(() => {
      editor.commands.command(({ tr }) => {
        tr.insertText(" see you");
        return true;
      });
    });

    expect(body().querySelector("a")?.textContent).toBe("Intro call");
    expect(body().textContent).toBe("Intro call see you");
  });

  it("keeps selected text and adds the link after it", async () => {
    const { editor, insert } = await editorWith("<p>Hello world</p>");
    placeCursor(editor, { from: 1, to: 6 });
    insert("Intro call");

    await waitFor(() => expect(body().querySelector("a")).not.toBeNull());
    expect(body().textContent).toBe("HelloIntro call world");
  });

  it("goes above the signature when nobody has placed a cursor", async () => {
    const view = render(<RichTextBody html="<p></p>" onChange={onChange} />);
    await waitFor(() => expect(document.querySelector(".ProseMirror")).not.toBeNull());
    const signature = "<p>Regards</p><p>Nick</p>";
    view.rerender(<RichTextBody html={signature} onChange={onChange} />);
    await waitFor(() => expect(body().textContent).toBe("RegardsNick"));
    view.rerender(
      <RichTextBody
        html={signature}
        onChange={onChange}
        insertToken={{ text: "Intro call", href: LINK_URL, seq: 1 }}
      />,
    );

    await waitFor(() => expect(body().querySelector("a")).not.toBeNull());
    expect(body().querySelector("p")?.textContent).toBe("Intro call");
    expect(body().innerHTML.endsWith(signature)).toBe(true);
    const editor = document.querySelector<HTMLElement & { editor?: Editor }>(
      ".ProseMirror",
    )?.editor;
    act(() => {
      editor?.commands.command(({ tr }) => {
        tr.insertText(" today");
        return true;
      });
    });
    expect(body().querySelector("p")?.textContent).toBe("Intro call today");
    expect(body().querySelector("a")?.textContent).toBe("Intro call");
  });

  it("inserts a name that looks like markup as text", async () => {
    const { insert } = await editorWith("<p></p>");
    insert('<b>Bold</b> & "co"');

    await waitFor(() => expect(body().querySelector("a")).not.toBeNull());
    expect(body().querySelector("b, strong")).toBeNull();
    expect(body().querySelector("a")?.textContent).toBe('<b>Bold</b> & "co"');
  });
});
