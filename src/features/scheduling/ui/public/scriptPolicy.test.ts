// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { config } from "zod";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ["booking", () => import("./BookingPage")],
  ["manage", () => import("./ManagePage")],
])("the %s page never tries to run a string as code, which its policy forbids", async (_, load) => {
  config({ jitless: false });
  vi.resetModules();
  const BuiltinFunction = globalThis.Function;
  const tried: unknown[][] = [];
  const watched = new Proxy(BuiltinFunction, {
    construct(target, args: string[]) {
      tried.push(args);
      return Reflect.construct(target, args) as object;
    },
  });
  vi.stubGlobal("Function", watched);

  await load();

  expect(tried).toEqual([]);
  expect(config().jitless).toBe(true);
});
