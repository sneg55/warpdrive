import { describe, expect, it } from "vitest";
import { BOOKING_PAGE_PREFIX, SHARE_CODE_ALPHABET, SHARE_CODE_CHARS } from "@/constants/scheduling";
import { bookingPath, bookingTokenOf, isPublicToken } from "./bookingAddress";
import { newShareCode, newToken } from "./token";

const CODE = "k7qm2xpa9d";
const pathOf = (hostName: string, meetingName: string) =>
  bookingPath({ hostName, meetingName, code: CODE });
const segmentsOf = (path: string) => path.slice(BOOKING_PAGE_PREFIX.length).split("/");

describe("bookingPath", () => {
  it.each([
    ["Nick Example", "Intro call", "/book/nick/intro-call-k7qm2xpa9d"],
    ["  Zoë Example", "Nick's Q&A: 30 min!", "/book/zoe/nicks-q-a-30-min-k7qm2xpa9d"],
    ["jane.doe@example.com", "Demo", "/book/jane-doe/demo-k7qm2xpa9d"],
    ["Ник", "Знакомство", "/book/meet/k7qm2xpa9d"],
    ["Nick", "../?a=1#b", "/book/nick/a-1-b-k7qm2xpa9d"],
  ])("reads %s and %s as %s", (hostName, meetingName, path) => {
    expect(pathOf(hostName, meetingName)).toBe(path);
  });

  it("cuts a long meeting name between words", () => {
    expect(pathOf("Nick", "quarterly planning ".repeat(6))).toBe(
      "/book/nick/quarterly-planning-quarterly-planning-quarterly-k7qm2xpa9d",
    );
    expect(pathOf("Nick", "a".repeat(120))).toBe(`/book/nick/${"a".repeat(50)}-k7qm2xpa9d`);
  });
});

describe("bookingTokenOf", () => {
  it.each([
    ["Nick", "Intro call"],
    ["Ник", "Знакомство"],
  ])("finds the code in the address of %s and %s", (hostName, meetingName) => {
    expect(bookingTokenOf(segmentsOf(pathOf(hostName, meetingName)))).toBe(CODE);
  });

  it("ignores the words, so a renamed meeting keeps its old address", () => {
    expect(bookingTokenOf(["someone", `an-older-name-${CODE}`])).toBe(CODE);
  });

  it("returns the whole of an address sent before codes existed, hyphens and all", () => {
    const token = `${"a_B-9".repeat(8)}xyz`;
    expect(bookingTokenOf([token])).toBe(token);
  });

  it("finds nothing in a deeper address", () => {
    expect(isPublicToken(bookingTokenOf(["nick", "x", CODE]))).toBe(false);
  });
});

describe("isPublicToken", () => {
  it("accepts a new code and a long token", () => {
    expect(isPublicToken(newShareCode())).toBe(true);
    expect(isPublicToken(newToken())).toBe(true);
  });

  it.each([
    "",
    "x",
    `${CODE}a`,
    CODE.slice(1),
    CODE.toUpperCase(),
    "%00",
    `${CODE}\n`,
  ])("refuses %j", (token) => {
    expect(isPublicToken(token)).toBe(false);
  });
});

describe("newShareCode", () => {
  it("draws every place from the whole alphabet, without lookalikes", () => {
    const codes = Array.from({ length: 2000 }, newShareCode);
    expect(new Set(codes).size).toBe(codes.length);
    for (let place = 0; place < SHARE_CODE_CHARS; place += 1) {
      const seen = [...new Set(codes.map((code) => code[place]))].sort().join("");
      expect(seen).toBe([...SHARE_CODE_ALPHABET].sort().join(""));
    }
    expect(SHARE_CODE_ALPHABET).not.toMatch(/[01ilo]/);
  });
});
