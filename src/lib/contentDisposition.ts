const NON_ASCII_REPLACEMENT = "_";

function asciiFallback(filename: string): string {
  let out = "";
  for (const ch of filename) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 32 || code === 127 || ch === '"' || ch === "\\") continue;
    out += code > 126 ? NON_ASCII_REPLACEMENT : ch;
  }
  return out;
}

function rfc5987(filename: string): string {
  return encodeURIComponent(filename).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function attachmentDisposition(filename: string): string {
  return `attachment; filename="${asciiFallback(filename)}"; filename*=UTF-8''${rfc5987(filename)}`;
}
