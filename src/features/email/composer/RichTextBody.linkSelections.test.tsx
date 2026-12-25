// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { body, editorWith, LINK_URL, placeCursor } from "./linkEditorKit";

afterEach(cleanup);

const IMAGE = "https://img.test/a.png";

const linked = () =>
  waitFor(() => expect(body().querySelector("a")).toHaveAttribute("href", LINK_URL));
const kind = (editor: Editor) => editor.state.selection.toJSON().type as string;

function typeNext(editor: Editor): void {
  act(() => {
    editor.commands.command(({ tr }) => {
      tr.insertText(" later");
      return true;
    });
  });
  expect(body().querySelector("a")?.textContent).toBe("Intro call");
  expect(body().textContent).toContain("Intro call later");
  expect(document.querySelector(".ProseMirror")).toBeInTheDocument();
}

function addImage(editor: Editor): void {
  act(() => void editor.chain().focus().setImage({ src: IMAGE }).run());
}

type DocNode = Editor["state"]["doc"];

function selectNode(editor: Editor, wanted: (node: DocNode) => boolean): void {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (wanted(node)) at = pos;
  });
  fireEvent.focus(editor.view.dom);
  act(() => void editor.commands.setNodeSelection(at));
}

const selectImage = (editor: Editor) => selectNode(editor, (node) => node.type.name === "image");

describe("RichTextBody, a link over a selection that holds no text position", () => {
  it("keeps the text after Select All", async () => {
    const { editor, insert } = await editorWith("<p>Hello</p><p>Nick</p>");
    fireEvent.focus(editor.view.dom);
    act(() => void editor.commands.selectAll());
    expect(kind(editor)).toBe("all");
    insert("Intro call");

    await linked();
    expect(body().textContent).toBe("HelloNickIntro call");
    typeNext(editor);
  });

  it.each([
    ["in an empty body", "<p></p>", 1, "Intro call"],
    ["after typed text", "<p>Hello</p>", 6, "HelloIntro call"],
  ])("goes after an image just inserted %s", async (_, html, at, text) => {
    const { editor, insert } = await editorWith(html);
    placeCursor(editor, at);
    addImage(editor);
    expect(kind(editor)).toBe("node");
    insert("Intro call");

    await linked();
    expect(body().querySelector("img")).toHaveAttribute("src", IMAGE);
    expect(body().textContent).toBe(text);
    typeNext(editor);
  });

  it.each([
    ["blockquote", `<blockquote><p>q</p><img src="${IMAGE}"></blockquote><p>end</p>`],
    ["li", `<ul><li><p>q</p><img src="${IMAGE}"></li></ul><p>end</p>`],
  ])("stays inside the %s that holds the selected image", async (container, html) => {
    const { editor, insert } = await editorWith(html);
    selectImage(editor);
    expect(kind(editor)).toBe("node");
    insert("Intro call");

    await linked();
    expect(body().querySelector(`${container} a`)).not.toBeNull();
    expect(body().querySelector("img")).not.toBeNull();
    typeNext(editor);
    expect(body().querySelector(container)?.textContent).toBe("qIntro call later");
  });

  it.each([
    ["first", "One"],
    ["last", "Three"],
  ])("goes under the list when its %s item is selected", async (_, chosen) => {
    const { editor, insert } = await editorWith(
      "<ul><li><p>One</p></li><li><p>Two</p></li><li><p>Three</p></li></ul><p>end</p>",
    );
    selectNode(editor, (node) => node.type.name === "listItem" && node.textContent === chosen);
    expect(kind(editor)).toBe("node");
    insert("Intro call");

    await linked();
    typeNext(editor);
    expect(body().querySelectorAll("ul")).toHaveLength(1);
    expect([...body().children].map((block) => block.textContent)).toEqual([
      "OneTwoThree",
      "Intro call later",
      "end",
    ]);
  });

  it("goes in at a gap cursor before an image", async () => {
    const { editor, insert } = await editorWith(`<img src="${IMAGE}"><p>end</p>`);
    fireEvent.focus(editor.view.dom);
    act(() => {
      const selections = Object.getPrototypeOf(editor.state.selection.constructor) as {
        fromJSON: (doc: unknown, json: unknown) => Editor["state"]["selection"];
      };
      const gap = selections.fromJSON(editor.state.doc, { type: "gapcursor", pos: 0 });
      editor.view.dispatch(editor.state.tr.setSelection(gap));
    });
    expect(kind(editor)).toBe("gapcursor");
    insert("Intro call");

    await linked();
    expect(body().querySelector("img")).not.toBeNull();
    expect(body().textContent).toBe("Intro callend");
    typeNext(editor);
  });
});
