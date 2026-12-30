import { PgBoss } from "pg-boss";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { createBoss } from "./createBoss";

describe("createBoss", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a PgBoss instance", () => {
    expect(createBoss("postgres://localhost:5432/none", 10)).toBeInstanceOf(PgBoss);
  });

  it("survives an error event and logs it with the registered id", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const boss = createBoss("postgres://localhost:5432/none", 10);

    expect(() => boss.emit("error", new Error("getaddrinfo EAI_AGAIN postgres"))).not.toThrow();

    expect(logged).toHaveBeenCalledTimes(1);
    const line = String(logged.mock.calls[0]?.[0]);
    expect(line).toContain(ERROR_IDS.JOBS_BOSS_ERROR);
    expect(line).toContain("getaddrinfo EAI_AGAIN postgres");
  });

  it("keeps surviving repeated error events", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const boss = createBoss("postgres://localhost:5432/none", 10);

    boss.emit("error", new Error("first"));
    boss.emit("error", new Error("second"));

    expect(logged).toHaveBeenCalledTimes(2);
  });
});
