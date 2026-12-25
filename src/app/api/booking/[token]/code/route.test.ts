import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import {
  answered,
  context,
  freshRequestState,
  openLink,
  postFrom,
  publicWorld,
  refusal,
} from "@/features/scheduling/publicRoutes.test-helpers";
import { newToken } from "@/features/scheduling/token";
import { ok } from "@/types/result";

const sendGmail = vi.hoisted(() => vi.fn());
vi.mock("@/features/email/sendSystem", () => ({ sendGmail }));
vi.mock("@/db/client", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).dbModule(),
);
vi.mock("@/features/scheduling/google/access", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).accessModule(),
);

import { POST } from "./route";

let world: Awaited<ReturnType<typeof publicWorld>>;
beforeAll(async () => {
  world = await publicWorld();
});
afterAll(async () => {
  await world.close();
});
beforeEach(() => {
  freshRequestState();
  sendGmail.mockReset().mockResolvedValue(ok({ providerMessageId: "m1" }));
});

const send = async (token: string, body: unknown, ip = "10.0.0.1") =>
  answered(await POST(postFrom(ip, body), context(token)));

test("emails a code and answers with nothing about it", async () => {
  const { token } = await openLink(world.db, world.meetingTypeId, { requiresEmailCode: true });
  const res = await send(token, { email: "jane@example.com" });
  expect([res.status, res.body]).toEqual([200, { ok: true }]);
  expect(sendGmail).toHaveBeenCalledOnce();
});

test("limits code requests to 10 an hour per address and 30 per link", async () => {
  const token = newToken();
  for (let i = 0; i < 10; i++) expect((await send(token, {})).status).toBe(400);
  expect((await send(token, {})).body).toEqual(refusal(ERROR_IDS.SCHED_RATE_LIMITED));
  for (let i = 0; i < 20; i++) expect((await send(token, {}, `10.3.0.${i}`)).status).toBe(400);
  expect((await send(token, {}, "10.4.0.1")).status).toBe(429);
});

test.each([
  ["too many codes", ERROR_IDS.SCHED_TOO_MANY_CODES, 429],
  ["an email that would not go", ERROR_IDS.SCHED_CODE_NOT_SENT, 424],
])("tells the visitor about %s", async (_name, id, status) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { token } = await openLink(world.db, world.meetingTypeId, { requiresEmailCode: true });
  const email = `${id.toLowerCase()}@example.com`;
  if (id === ERROR_IDS.SCHED_TOO_MANY_CODES) {
    for (let i = 0; i < 3; i++) await send(token, { email });
  } else {
    sendGmail.mockResolvedValue({ ok: false, error: { id: ERROR_IDS.GMAIL_API_EXHAUSTED } });
  }
  const res = await send(token, { email });
  vi.restoreAllMocks();
  expect([res.status, res.body]).toEqual([status, refusal(id)]);
});
