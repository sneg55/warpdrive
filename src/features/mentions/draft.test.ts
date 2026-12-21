import { describe, expect, it } from "vitest";
import {
  activeMentionQuery,
  bodyFromDraft,
  draftFromBody,
  editDraft,
  insertMention,
  matchMentionUsers,
} from "./draft";

const JANE = "11111111-1111-1111-1111-111111111111";
const OTHER_JANE = "22222222-2222-2222-2222-222222222222";
const body = `hi @[Jane Roe](${JANE}) ok`;

function edited(from: string, text: string, caret: number): string {
  return bodyFromDraft(editDraft(draftFromBody(from), text, caret));
}

describe("mention drafts", () => {
  it("shows names instead of ids and restores the same body", () => {
    const draft = draftFromBody(body);
    expect(draft.text).toBe("hi @Jane Roe ok");
    expect(bodyFromDraft(draft)).toBe(body);
  });

  it("keeps a mention when text is typed before, after or right against it", () => {
    expect(edited(body, "oh hi @Jane Roe ok", 3)).toBe(`oh ${body}`);
    expect(edited(body, "hi @Jane Roe okay", 17)).toBe(`${body}ay`);
    expect(edited(`@[Jane Roe](${JANE})`, "@@Jane Roe", 1)).toBe(`@@[Jane Roe](${JANE})`);
    expect(edited(`@[Jane Roe](${JANE})`, "@Jane Roe!", 10)).toBe(`@[Jane Roe](${JANE})!`);
  });

  it("turns a mention into plain text once its name is edited", () => {
    expect(edited(body, "hi @Jane Ro ok", 11)).toBe("hi @Jane Ro ok");
  });

  it("keeps two users with the same name apart", () => {
    const both = `@[Jane](${JANE}) @[Jane](${OTHER_JANE})`;
    expect(edited(both, "@Jane", 0)).toBe(`@[Jane](${OTHER_JANE})`);
    expect(edited(both, "@Jane ", 6)).toBe(`@[Jane](${JANE}) `);
  });

  it("inserts the picked user in place of the typed query, with the caret after it", () => {
    const next = insertMention(
      draftFromBody("ask @ja now"),
      { start: 4, end: 7 },
      { id: JANE, name: "Jane Roe" },
    );
    expect(bodyFromDraft(next.draft)).toBe(`ask @[Jane Roe](${JANE}) now`);
    expect(next.draft.text.slice(0, next.caret)).toBe("ask @Jane Roe ");
  });
});

describe("activeMentionQuery", () => {
  const at = (text: string) => activeMentionQuery(draftFromBody(text), text.length);

  it("opens on @ at the start, after a space and after a bracket", () => {
    expect(at("@")).toEqual({ start: 0, end: 1, query: "" });
    expect(at("ask @ja")).toEqual({ start: 4, end: 7, query: "ja" });
    expect(at("(@ja")).toEqual({ start: 1, end: 4, query: "ja" });
    expect(at("@jane r")).toEqual({ start: 0, end: 7, query: "jane r" });
    expect(at("@mary ann smith")).toEqual({ start: 0, end: 15, query: "mary ann smith" });
  });

  it("stays closed inside an email address, on a new line and after a finished mention", () => {
    expect(at("mail jane@example")).toBeNull();
    expect(at("@ja\n")).toBeNull();
    const draft = draftFromBody(`@[Jane Roe](${JANE})`);
    expect(activeMentionQuery(draft, draft.text.length)).toBeNull();
  });
});

it("matches users by any part of the name, those starting with the query first", () => {
  const users = [
    { id: "1", name: "Maja Ek" },
    { id: "2", name: "Jan Berg" },
    { id: "3", name: "Bo Jansson" },
    { id: "4", name: "Cy" },
  ];
  expect(matchMentionUsers(users, "JA").map((u) => u.name)).toEqual([
    "Bo Jansson",
    "Jan Berg",
    "Maja Ek",
  ]);
  expect(matchMentionUsers(users, "").map((u) => u.name)).toEqual([
    "Bo Jansson",
    "Cy",
    "Jan Berg",
    "Maja Ek",
  ]);
});
