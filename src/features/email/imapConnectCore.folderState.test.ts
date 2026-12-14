import { expect, it } from "vitest";
import { probeFolderState } from "./imapConnectCore";

it("keeps the stored cursor when UIDVALIDITY is unchanged", () => {
  expect(
    probeFolderState({ uidValidity: 111, uidNext: 60 }, { uidvalidity: "111", lastUid: "41" }),
  ).toEqual({ uidvalidity: "111", lastUid: "41" });
});

it("anchors at the live uidNext when UIDVALIDITY changed", () => {
  expect(
    probeFolderState({ uidValidity: 9, uidNext: 50 }, { uidvalidity: "111", lastUid: "41" }),
  ).toEqual({ uidvalidity: "9", lastUid: "49" });
});

it("anchors at the live uidNext when no cursor is stored", () => {
  expect(probeFolderState({ uidValidity: 111, uidNext: 42 }, undefined)).toEqual({
    uidvalidity: "111",
    lastUid: "41",
  });
});

it("anchors at zero when the probe could not read the folder", () => {
  expect(probeFolderState(undefined, undefined)).toEqual({ uidvalidity: "0", lastUid: "0" });
});
