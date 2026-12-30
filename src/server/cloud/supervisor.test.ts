import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { type ProcessSpec, runToCompletion, superviseUntilExit } from "./supervisor";

const FOREVER = "setInterval(() => {}, 1000);";
const never = () => new AbortController().signal;

function script(name: string, code: string): ProcessSpec {
  return { name, args: ["-e", code], env: {} };
}

function markerFile(): string {
  return path.join(mkdtempSync(path.join(tmpdir(), "supervisor-")), "marker");
}

function logsSigterm(name: string, file: string): ProcessSpec {
  return script(
    name,
    `const fs = require("node:fs");
     process.on("SIGTERM", () => { fs.appendFileSync(${JSON.stringify(file)}, "stopped"); process.exit(0); });
     fs.writeFileSync(${JSON.stringify(file)}, "ready ");
     ${FOREVER}`,
  );
}

function ready(file: string): Promise<void> {
  return expect.poll(() => existsSync(file) && readFileSync(file, "utf8")).toBe("ready ");
}

describe("runToCompletion", () => {
  test("is ok when the process finishes cleanly, with the environment it was given", async () => {
    const spec = {
      ...script("migrate", "process.exit(process.env.X === '1' ? 0 : 9)"),
      env: { X: "1" },
    };
    expect(await runToCompletion(spec, never())).toEqual({ ok: true, value: undefined });
  });

  test("names the process that failed", async () => {
    const result = await runToCompletion(script("migrate", "process.exit(1)"), never());
    expect(result).toEqual({ ok: false, error: "migrate exited with code 1" });
  });

  test("stops the process when the container is told to stop", async () => {
    const file = markerFile();
    const stop = new AbortController();
    const pending = runToCompletion(logsSigterm("migrate", file), stop.signal);
    await ready(file);
    stop.abort();
    await pending;
    expect(readFileSync(file, "utf8")).toBe("ready stopped");
  });
});

describe("superviseUntilExit", () => {
  test("stops the rest and fails when one process ends, even cleanly", async () => {
    const app = markerFile();
    const ws = markerFile();
    const worker = script(
      "worker",
      `const fs = require("node:fs");
       setInterval(() => { if ([${JSON.stringify(app)}, ${JSON.stringify(ws)}].every((f) => fs.existsSync(f))) process.exit(0); }, 10);`,
    );
    const { exitCode } = await superviseUntilExit(
      [logsSigterm("app", app), logsSigterm("ws", ws), worker],
      { stopGraceMs: 5_000 },
      never(),
    );
    expect(exitCode).toBe(1);
    expect(readFileSync(app, "utf8")).toBe("ready stopped");
    expect(readFileSync(ws, "utf8")).toBe("ready stopped");
  });

  test("passes a stop to every process and ends cleanly", async () => {
    const files = [markerFile(), markerFile()];
    const stop = new AbortController();
    const pending = superviseUntilExit(
      files.map((file, i) => logsSigterm(`p${i}`, file)),
      { stopGraceMs: 5_000 },
      stop.signal,
    );
    await Promise.all(files.map(ready));
    stop.abort();
    expect(await pending).toEqual({ exitCode: 0 });
    for (const file of files) expect(readFileSync(file, "utf8")).toBe("ready stopped");
  });

  test("ends a process that ignores the stop", async () => {
    const file = markerFile();
    const stubborn = script(
      "app",
      `process.on("SIGTERM", () => {});
       require("node:fs").writeFileSync(${JSON.stringify(file)}, "ready ");
       ${FOREVER}`,
    );
    const stop = new AbortController();
    const pending = superviseUntilExit([stubborn], { stopGraceMs: 50 }, stop.signal);
    await ready(file);
    stop.abort();
    expect(await pending).toEqual({ exitCode: 0 });
  });

  test("starts nothing when the stop came first", async () => {
    const file = markerFile();
    const result = await superviseUntilExit(
      [logsSigterm("app", file)],
      { stopGraceMs: 50 },
      AbortSignal.abort(),
    );
    expect(result).toEqual({ exitCode: 0 });
    expect(existsSync(file)).toBe(false);
  });
});
