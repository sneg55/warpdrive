function indentOf(line: string): string {
  return line.slice(0, line.length - line.trimStart().length);
}

export function restartErrorBlock(vhostText: string): string {
  const lines = vhostText.split("\n");
  const start = lines.findIndex((l) => l.trimStart().startsWith("handle_errors"));
  if (start === -1) return "";
  const indent = indentOf(lines[start] ?? "");
  const end = lines.findIndex((l, i) => i > start && l === `${indent}}`);
  const block = lines.slice(start, end === -1 ? undefined : end + 1);
  return block.map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join("\n");
}

export function restartPageHtml(vhostText: string): string {
  const lines = vhostText.split("\n");
  const open = lines.findIndex((l) => l.trimEnd().endsWith("respond <<HTML"));
  if (open === -1) return "";
  const close = lines.findIndex((l, i) => i > open && l.trim().startsWith("HTML "));
  if (close === -1) return "";
  const indent = indentOf(lines[close] ?? "");
  return lines
    .slice(open + 1, close)
    .map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l))
    .join("\n");
}
