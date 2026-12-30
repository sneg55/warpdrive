import { type ChildProcess, spawn } from "node:child_process";
import type { RawEnv } from "@/config/cloudEnv";
import { err, ok, type Result } from "@/types/result";

export interface ProcessSpec {
  name: string;
  args: string[];
  env: RawEnv;
}

function start({ args, env }: ProcessSpec): ChildProcess {
  return spawn(process.execPath, args, { env: env as NodeJS.ProcessEnv, stdio: "inherit" });
}

function untilExit(child: ChildProcess): Promise<string> {
  return new Promise((resolve) => {
    child.once("error", (cause) => resolve(cause.message));
    child.once("exit", (code, killedBy) => {
      resolve(code === null ? `signal ${killedBy ?? "unknown"}` : `code ${code}`);
    });
  });
}

function untilAborted(signal: AbortSignal): Promise<null> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve(null);
    signal.addEventListener("abort", () => resolve(null), { once: true });
  });
}

export async function runToCompletion(
  spec: ProcessSpec,
  signal: AbortSignal,
): Promise<Result<void, string>> {
  if (signal.aborted) return err(`${spec.name} was not started`);
  const child = start(spec);
  const stop = () => child.kill("SIGTERM");
  signal.addEventListener("abort", stop, { once: true });
  const ending = await untilExit(child);
  signal.removeEventListener("abort", stop);
  return ending === "code 0" ? ok(undefined) : err(`${spec.name} exited with ${ending}`);
}

export async function superviseUntilExit(
  specs: ProcessSpec[],
  { stopGraceMs }: { stopGraceMs: number },
  signal: AbortSignal,
): Promise<{ exitCode: number }> {
  if (signal.aborted) return { exitCode: 0 };
  const children = specs.map((spec) => {
    const child = start(spec);
    return {
      child,
      ended: untilExit(child).then((ending) => `${spec.name} exited with ${ending}`),
    };
  });

  const firstToEnd = await Promise.race([
    untilAborted(signal),
    ...children.map(({ ended }) => ended),
  ]);
  if (firstToEnd !== null) console.error(`${firstToEnd}; stopping the container`);

  for (const { child } of children) child.kill("SIGTERM");
  const giveUp = setTimeout(() => {
    for (const { child } of children) child.kill("SIGKILL");
  }, stopGraceMs);
  await Promise.all(children.map(({ ended }) => ended));
  clearTimeout(giveUp);
  return { exitCode: firstToEnd === null ? 0 : 1 };
}
