import { describe, expect, it, vi } from "vitest";

vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/features/email/provider/resolveProvider", () => ({ resolveProvider: vi.fn() }));
vi.mock("@/server/trpc/context", () => ({
  createContext: vi.fn(() => Promise.resolve({ actor: { id: "u1" } })),
}));

const download = vi.hoisted(() => ({ filename: "" }));
vi.mock("@/features/email/attachmentDownload", () => ({
  resolveAttachmentDownload: vi.fn(() =>
    Promise.resolve({
      ok: true,
      value: { bytes: Buffer.from("x"), mimeType: "application/pdf", filename: download.filename },
    }),
  ),
}));

import type { NextRequest } from "next/server";
import { GET } from "./route";

async function fetchAttachment(filename: string): Promise<Response> {
  download.filename = filename;
  return GET({} as NextRequest, { params: Promise.resolve({ attachmentId: "a1" }) });
}

describe("GET /api/email/attachments/[attachmentId]", () => {
  it("serves an attachment whose filename has an em dash", async () => {
    const res = await fetchAttachment("Q4 plan — final.pdf");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain(
      "filename*=UTF-8''Q4%20plan%20%E2%80%94%20final.pdf",
    );
  });

  it("serves an attachment with a Cyrillic filename", async () => {
    const res = await fetchAttachment("Договор.pdf");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("filename*=UTF-8''");
  });
});
