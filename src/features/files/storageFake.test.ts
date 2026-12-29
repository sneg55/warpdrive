import { expect, it } from "vitest";
import { FakeStorageClient } from "./storageFake";

it("forgets an uploaded object's bytes once it is deleted, as real storage does", async () => {
  const storage = new FakeStorageClient();
  const signal = new AbortController().signal;
  await storage.putObject("files/a.png", new Uint8Array([1, 2]), "image/png", signal);
  expect((await storage.getObjectBytes("files/a.png", signal)).ok).toBe(true);
  await storage.deleteObject("files/a.png", signal);
  expect((await storage.getObjectBytes("files/a.png", signal)).ok).toBe(false);
});
