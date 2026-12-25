import type { Editor } from "@tiptap/react";

export interface LinkToInsert {
  text: string;
  href: string;
  cursorPlaced: boolean;
}

type Position = Editor["state"]["selection"]["$to"];
type NodeType = Position["parent"]["type"];

function nearestParagraphPosition($pos: Position, paragraph: NodeType): number {
  const index = $pos.index();
  return $pos.parent.canReplaceWith(index, index, paragraph) ? $pos.pos : $pos.after();
}

export function insertLink(editor: Editor, { text, href, cursorPlaced }: LinkToInsert): void {
  if (!cursorPlaced) editor.commands.setTextSelection(0);
  const { link } = editor.schema.marks;
  const { paragraph } = editor.schema.nodes;
  if (link === undefined || paragraph === undefined) return;
  const { to, $to } = editor.state.selection;
  const anchor = { type: "text", text, marks: [{ type: link.name, attrs: { href } }] };
  const lineAbove = !cursorPlaced && $to.parent.content.size > 0;
  if (lineAbove || !$to.parent.type.allowsMarkType(link)) {
    const at = lineAbove ? 0 : nearestParagraphPosition($to, paragraph);
    editor
      .chain()
      .insertContentAt(at, { type: "paragraph", content: [anchor] })
      .setTextSelection(at + text.length + 1)
      .run();
    return;
  }
  const kept = $to
    .marks()
    .filter((mark) => mark.type !== link)
    .filter((mark) => !mark.type.excludes(link) && !link.excludes(mark.type))
    .map((mark) => ({ type: mark.type.name, attrs: mark.attrs }));
  const followsLink = $to.nodeBefore?.marks.some((mark) => mark.type === link) === true;
  const linked = { ...anchor, marks: [...kept, ...anchor.marks] };
  editor.commands.insertContentAt(to, followsLink ? [{ type: "text", text: " " }, linked] : linked);
}
