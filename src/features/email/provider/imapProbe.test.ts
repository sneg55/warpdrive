import type { ListResponse } from "imapflow";
import { expect, it } from "vitest";
import { type ImapProbeClient, makeImapProbe } from "./imapClient";
import type { ImapCredentials } from "./imapCredentials";

interface FakeBox {
  uidValidity: number;
  uidNext: number;
  exists: number;
  deleted: Set<number>;
}

const credentials: ImapCredentials = {
  username: "team@example.com",
  password: "secret",
  allowSelfSigned: false,
  port: 993,
  secure: true,
};

function flagsFor(path: string): string[] {
  if (path === "Sent") return ["\\Sent"];
  if (path === "Trash") return ["\\Trash"];
  return [];
}

function listed(path: string): ListResponse {
  return {
    path,
    pathAsListed: path,
    name: path,
    delimiter: "/",
    parent: [],
    parentPath: "",
    flags: new Set(flagsFor(path)),
    listed: true,
    subscribed: true,
  };
}

function fakeMailboxClient(boxes: Map<string, FakeBox>): ImapProbeClient {
  let selected: { path: string; readOnly: boolean } | null = null;
  const box = (path: string): FakeBox => {
    const found = boxes.get(path);
    if (found === undefined) throw new Error(`no such mailbox: ${path}`);
    return found;
  };
  const client = {
    connect: () => Promise.resolve(),
    list: () => Promise.resolve([...boxes.keys()].map(listed)),
    status: (path: string | string[]) => {
      const found = box(String(path));
      return Promise.resolve({
        path: String(path),
        uidValidity: BigInt(found.uidValidity),
        uidNext: found.uidNext,
      });
    },
    mailboxOpen: (path: string, options?: { readOnly?: boolean }) => {
      selected = { path, readOnly: options?.readOnly === true };
      const found = box(path);
      return Promise.resolve({
        path,
        uidValidity: BigInt(found.uidValidity),
        uidNext: found.uidNext,
        exists: found.exists,
      });
    },
    mailboxClose: () => {
      if (selected !== null && !selected.readOnly) {
        const found = box(selected.path);
        found.exists -= found.deleted.size;
        found.deleted.clear();
      }
      selected = null;
      return Promise.resolve();
    },
    logout: () => Promise.resolve(),
    close: () => undefined,
  };
  return client;
}

it("fails the probe when STATUS is refused for a role folder", async () => {
  const boxes = new Map<string, FakeBox>([
    ["INBOX", { uidValidity: 7, uidNext: 3, exists: 2, deleted: new Set() }],
    ["Sent", { uidValidity: 8, uidNext: 1, exists: 0, deleted: new Set() }],
    ["Trash", { uidValidity: 9, uidNext: 1, exists: 0, deleted: new Set() }],
  ]);
  const base = fakeMailboxClient(boxes);
  const probe = makeImapProbe(() => ({
    ...base,
    status: () => Promise.resolve(false),
  }));

  const result = await probe(credentials, "imap.example.com", AbortSignal.timeout(2000));

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.id).toBe("E_IMAP_002");
});

it("anchors the role folders without expunging messages flagged deleted", async () => {
  const boxes = new Map<string, FakeBox>([
    ["INBOX", { uidValidity: 7, uidNext: 3, exists: 2, deleted: new Set([2]) }],
    ["Sent", { uidValidity: 8, uidNext: 1, exists: 0, deleted: new Set() }],
    ["Trash", { uidValidity: 9, uidNext: 1, exists: 0, deleted: new Set() }],
  ]);
  const probe = makeImapProbe(() => fakeMailboxClient(boxes));

  const result = await probe(credentials, "imap.example.com", AbortSignal.timeout(2000));

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(boxes.get("INBOX")?.exists).toBe(2);
  expect(boxes.get("INBOX")?.deleted).toEqual(new Set([2]));
  expect(result.value.folders.find((f) => f.path === "INBOX")).toMatchObject({
    uidValidity: 7,
    uidNext: 3,
  });
  expect(result.value.folders.find((f) => f.path === "Sent")).toMatchObject({
    uidValidity: 8,
    uidNext: 1,
  });
  expect(result.value.folders.find((f) => f.path === "Trash")).toMatchObject({
    uidValidity: 9,
    uidNext: 1,
  });
});
