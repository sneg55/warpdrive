import { describe, expect, it } from "vitest";
import { type BookingRequest, parseBookingRequest } from "./bookingRequest";
import { formRows, problemWith } from "./ui/public/inviteeDraft";

const FIELDS = [{ id: "size", label: "Company size", required: false }];
const good = { name: "Jane Doe", email: "jane@example.com", size: "50" };

function formMessage(patch: Partial<typeof good>): string | null {
  const { name, email, size } = { ...good, ...patch };
  const rows = formRows(FIELDS, { name, email, answers: { size }, code: "" });
  return rows.map(problemWith).find((problem) => problem !== null) ?? null;
}

function serverTakes(patch: Partial<typeof good>): boolean {
  const { name, email, size } = { ...good, ...patch };
  const request: BookingRequest = {
    start: "2030-01-08T10:00:00.000Z",
    name,
    email,
    timeZone: "UTC",
    answers: [{ fieldId: "size", value: size }],
    idempotencyKey: "00000000-0000-4000-8000-000000000001",
  };
  return parseBookingRequest(request).ok;
}

const NO_ADDRESS = "Enter your name without a web address.";
const BAD_EMAIL = "Enter a valid email address.";
const HIDDEN = "Remove the tab or hidden character.";

describe("the form and the server agree on what an invitee may type", () => {
  it.each([
    [{ name: "Jane https://evil.example" }, NO_ADDRESS],
    [{ name: "Jane WWW.evil.example" }, NO_ADDRESS],
    [{ name: "Claim your prize at evil-site.com/win" }, NO_ADDRESS],
    [{ name: "Win at evil.com" }, NO_ADDRESS],
    [{ name: "EVIL.CO.UK, call me" }, NO_ADDRESS],
    [{ name: "t.co/abc" }, NO_ADDRESS],
    [{ name: "10.0.0.1/win" }, NO_ADDRESS],
    [{ name: "сайт.рф" }, NO_ADDRESS],
    [{ name: "xn--80aswg.xn--p1ai" }, NO_ADDRESS],
    [{ name: "Jane\tDoe" }, HIDDEN],
    [{ name: "  " }, "Enter your name."],
    [{ name: "a".repeat(101) }, "Use 100 characters or fewer."],
    [{ email: "jane..doe@example.com" }, BAD_EMAIL],
    [{ email: "jane.@example.com" }, BAD_EMAIL],
    [{ email: "jané@example.com" }, BAD_EMAIL],
    [{ email: "jane(x)@example.com" }, BAD_EMAIL],
    [{ email: "jane@example" }, BAD_EMAIL],
    [{ email: " " }, "Enter your email address."],
    [{ email: `${"a".repeat(250)}@example.com` }, "Use 254 characters or fewer."],
    [{ size: "a".repeat(501) }, "Use 500 characters or fewer."],
    [{ size: "a\u0000b" }, HIDDEN],
  ])("both refuse %j, and the form says why", (patch, message) => {
    expect([formMessage(patch), serverTakes(patch)]).toEqual([message, false]);
  });

  it.each([
    {},
    { name: "  Jane Doe  " },
    { name: "a".repeat(100) },
    { name: "Zoë O'Neil-Świątek" },
    { name: "J. Smith" },
    { name: "Smith Jr." },
    { name: "Dr. A. Berg" },
    { name: "O'Neil" },
    { name: "St. John" },
    { name: "J.R.R. Tolkien, Ph.D." },
    { name: "Jane Doe / Acme" },
    { email: " Jane+crm@Example.co.uk " },
    { size: "" },
    { size: "see https://example.com\tthanks" },
  ])("both accept %j", (patch) => {
    expect([formMessage(patch), serverTakes(patch)]).toEqual([null, true]);
  });
});
