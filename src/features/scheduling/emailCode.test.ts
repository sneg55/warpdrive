import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb, type TestDb } from "@/test/db";
import { err, ok } from "@/types/result";
import { book } from "./book";
import {
  at,
  bookingRequest,
  fakeDeps,
  seedHost,
  seedLink,
  startBoss,
} from "./bookingFixtures.test-helpers";
import { sendEmailCode } from "./emailCode";
import type { SendMail } from "./emailCodeMail";
import { insertBooking, signal, typeId } from "./linkFixtures.test-helpers";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;
let visitors = 0;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await queue.stop();
  await h.close();
});

const MINUTE = 60_000;
const newAddress = () => `visitor${++visitors}@example.com`;

async function setup(patch: Partial<Parameters<typeof seedLink>[1]> = {}) {
  const host = await seedHost(h.db);
  const made = await seedLink(h.db, {
    ownerId: host.id,
    activityTypeId: meeting,
    requiresEmailCode: true,
    ...patch,
  });
  const fake = fakeDeps();
  const send = vi.fn<SendMail>(() => Promise.resolve(ok({ providerMessageId: "m1" })));
  const ask = async (email: string, token = made.token) => {
    const r = await sendEmailCode(h.db, { now: fake.deps.now, send }, token, { email }, signal);
    return r.ok ? "sent" : r.error.id;
  };
  const codeFor = async (email: string) => {
    expect(await ask(email)).toBe("sent");
    const text = send.mock.calls.at(-1)?.[1].bodyText ?? "";
    return /\b\d{6}\b/.exec(text)?.[0] ?? "none";
  };
  const tryBook = async (patch: Parameters<typeof bookingRequest>[0], token = made.token) => {
    const r = await book(h.db, fake.deps, token, bookingRequest(patch), signal);
    return r.ok ? "booked" : r.error.id;
  };
  return { host, ...made, ...fake, send, ask, codeFor, tryBook };
}

const wrongFor = (code: string) => (code === "111111" ? "222222" : "111111");

describe("a link that asks for an email code", () => {
  it("books with the code that was emailed, once", async () => {
    const { codeFor, tryBook } = await setup();
    const email = newAddress();
    expect(await tryBook({ email })).toBe(ERROR_IDS.SCHED_CODE_REQUIRED);
    const code = await codeFor(email);
    expect(await tryBook({ email, code: wrongFor(code) })).toBe(ERROR_IDS.SCHED_CODE_WRONG);
    expect(await tryBook({ email, code })).toBe("booked");
    expect(await tryBook({ email, code, start: at("12:00") })).toBe(ERROR_IDS.SCHED_CODE_WRONG);
  });

  it("sends from the host's mailbox, with nothing in it but the code and the host's name", async () => {
    const { host, codeFor, send } = await setup();
    const code = await codeFor("Someone.New@Example.com");
    const [account, message] = send.mock.calls[0] ?? [];
    expect(account).toMatchObject({ userId: host.id, emailAddress: `${host.id}@example.com` });
    expect(message).toMatchObject({
      to: ["someone.new@example.com"],
      subject: `${code} is your booking code`,
      bodyText: `${code} is your code to book a meeting with ${host.name}. It works once and expires in 10 minutes.\n\nIf you didn't try to book a meeting, you can ignore this email.`,
    });
    expect(message?.bodyHtml).toContain(code);
  });

  it("writes a host's name into the email as text", async () => {
    const { codeFor, host, send } = await setup();
    await h.pool.query("UPDATE users SET name = $1 WHERE id = $2", ["<b>Eve</b>", host.id]);
    await codeFor(newAddress());
    expect(send.mock.calls[0]?.[1].bodyHtml).toContain("&lt;b&gt;Eve&lt;/b&gt;");
  });

  it("takes a code only for its own address and its own link", async () => {
    const one = await setup();
    const other = await seedLink(h.db, {
      ownerId: one.host.id,
      activityTypeId: meeting,
      requiresEmailCode: true,
    });
    const email = newAddress();
    const code = await one.codeFor(email);
    expect(await one.tryBook({ email: newAddress(), code })).toBe(ERROR_IDS.SCHED_CODE_WRONG);
    expect(await one.tryBook({ email, code }, other.token)).toBe(ERROR_IDS.SCHED_CODE_WRONG);
    expect(await one.tryBook({ email, code })).toBe("booked");
  });

  it("stops taking a code after 10 minutes, or once a newer one is sent", async () => {
    const { codeFor, tryBook, clock } = await setup();
    const email = newAddress();
    const first = await codeFor(email);
    let second = await codeFor(email);
    while (second === first) second = await codeFor(email);
    expect(await tryBook({ email, code: first })).toBe(ERROR_IDS.SCHED_CODE_WRONG);
    clock.now = new Date(clock.now.getTime() + 10 * MINUTE);
    expect(await tryBook({ email, code: second })).toBe(ERROR_IDS.SCHED_CODE_WRONG);
  });

  it("gives up on a code after 5 wrong guesses, even when they arrive together", async () => {
    const { codeFor, tryBook } = await setup();
    const email = newAddress();
    const code = await codeFor(email);
    const guess = wrongFor(code);
    await Promise.all(Array.from({ length: 5 }, () => tryBook({ email, code: guess })));
    expect(await tryBook({ email, code })).toBe(ERROR_IDS.SCHED_CODE_WRONG);
  });

  it("keeps the code good when the time was taken", async () => {
    const { host, link, codeFor, tryBook } = await setup();
    const email = newAddress();
    const code = await codeFor(email);
    const taken = { linkId: link.id, hostId: host.id, typeId: meeting };
    await insertBooking(h.db, { ...taken, dueAt: new Date(at("10:00")) });
    expect(await tryBook({ email, code })).toBe(ERROR_IDS.SCHED_SLOT_TAKEN);
    expect(await tryBook({ email, code, start: at("14:00") })).toBe("booked");
  });

  it("answers a repeat of a booking that went through, though its code is used", async () => {
    const { codeFor, tryBook } = await setup();
    const email = newAddress();
    const sent = bookingRequest({ email, code: await codeFor(email) });
    expect([await tryBook(sent), await tryBook(sent)]).toEqual(["booked", "booked"]);
  });

  it("does not ask Google about a visitor without a good code", async () => {
    const { calendar, codeFor, tryBook } = await setup();
    const email = newAddress();
    const code = await codeFor(email);
    await tryBook({ email });
    await tryBook({ email, code: wrongFor(code) });
    expect(calendar.calls).toEqual([]);
  });
});

describe("sending an email code", () => {
  it("sends 3 an hour to one mailbox, whatever the link or the tag after a plus", async () => {
    const one = await setup();
    const two = await setup();
    const name = `visitor${++visitors}`;
    expect(await one.ask(`${name}@example.com`)).toBe("sent");
    expect(await one.ask(`${name}+a@example.com`)).toBe("sent");
    expect(await two.ask(`${name}+b@example.com`)).toBe("sent");
    expect(await two.ask(`${name}@example.com`)).toBe(ERROR_IDS.SCHED_TOO_MANY_CODES);
    expect(two.send).toHaveBeenCalledTimes(1);
    two.clock.now = new Date(two.clock.now.getTime() + 60 * MINUTE);
    expect(await two.ask(`${name}@example.com`)).toBe("sent");
  });

  it("counts the spellings of one Gmail address as one mailbox", async () => {
    const { ask, send } = await setup();
    const name = `visitor${++visitors}`;
    const spellings = [
      `${name}@gmail.com`,
      `v.${name.slice(1)}@gmail.com`,
      `${name}@googlemail.com`,
    ];
    for (const address of spellings) expect(await ask(address)).toBe("sent");
    expect(await ask(`vi.${name.slice(2)}+x@googlemail.com`)).toBe(ERROR_IDS.SCHED_TOO_MANY_CODES);
    expect(send.mock.calls.map(([, message]) => message.to[0])).toEqual(spellings);
    expect(await ask(`${name}@example.com`)).toBe("sent");
    expect(await ask(`v.${name.slice(1)}@example.com`)).toBe("sent");
  });

  it("holds the hourly limit when requests arrive together", async () => {
    const { ask, send } = await setup();
    const email = newAddress();
    await Promise.all(Array.from({ length: 6 }, () => ask(email)));
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("says when the email could not be sent, and does not count it", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { ask, send } = await setup();
    const email = newAddress();
    const down = err(new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "down"));
    send.mockResolvedValueOnce(down);
    expect(await ask(email)).toBe(ERROR_IDS.SCHED_CODE_NOT_SENT);
    expect(JSON.stringify(logged.mock.calls)).not.toContain(email);
    send.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await ask(email)).toBe(ERROR_IDS.SCHED_CODE_NOT_SENT);
    logged.mockRestore();
    expect([await ask(email), await ask(email), await ask(email)]).toEqual([
      "sent",
      "sent",
      "sent",
    ]);
  });

  it("sends nothing for a link that needs no code, is unknown or is used up", async () => {
    const plain = await setup({ requiresEmailCode: false });
    expect(await plain.ask(newAddress())).toBe(ERROR_IDS.SCHED_QUESTIONS_CHANGED);
    expect(await plain.tryBook({ email: newAddress() })).toBe("booked");
    expect(await plain.ask(newAddress(), "nope")).toBe(ERROR_IDS.SCHED_UNAVAILABLE);

    const once = await setup({
      kind: "specific",
      weeklyHours: null,
      offeredStarts: [at("10:00"), at("14:00")],
    });
    const taken = { linkId: once.link.id, hostId: once.host.id, typeId: meeting };
    await insertBooking(h.db, { ...taken, dueAt: new Date(at("10:00")) });
    expect(await once.ask(newAddress())).toBe(ERROR_IDS.SCHED_LINK_CLOSED);
    expect([...plain.send.mock.calls, ...once.send.mock.calls]).toEqual([]);
  });

  it("sends nothing to something that is not an address", async () => {
    const { ask, send } = await setup();
    expect(await ask("not an address")).toBe(ERROR_IDS.SCHED_INPUT_INVALID);
    expect(send).not.toHaveBeenCalled();
  });

  it("tells only somebody who has the code that the address may not book", async () => {
    const { host, link, codeFor, tryBook } = await setup();
    const email = newAddress();
    const booked = { linkId: link.id, hostId: host.id, typeId: meeting, inviteeEmail: email };
    for (const time of ["10:00", "11:00", "12:00"]) {
      await insertBooking(h.db, { ...booked, dueAt: new Date(at(time)) });
    }
    const next = { email, start: at("14:00") };
    const code = await codeFor(email);
    expect(await tryBook({ ...next, code: wrongFor(code) })).toBe(ERROR_IDS.SCHED_CODE_WRONG);
    expect(await tryBook({ ...next, code })).toBe(ERROR_IDS.SCHED_TOO_MANY_BOOKINGS);
  });
});
