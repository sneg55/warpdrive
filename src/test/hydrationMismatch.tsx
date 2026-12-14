import { act, type ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { vi } from "vitest";

export interface HydrationEnvironment {
  serverZone: string;
  clientZone: string;
  serverNow?: Date;
  clientNow?: Date;
}

export function hydrationErrors(
  tree: ReactElement,
  { serverZone, clientZone, serverNow, clientNow }: HydrationEnvironment,
): Promise<unknown[]> {
  const errors: unknown[] = [];
  vi.stubEnv("TZ", serverZone);
  if (serverNow !== undefined) vi.useFakeTimers({ now: serverNow, toFake: ["Date"] });
  const html = renderToString(tree);
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);
  vi.stubEnv("TZ", clientZone);
  if (clientNow !== undefined) vi.setSystemTime(clientNow);
  const consoleError = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    const text = args.map(String).join(" ");
    if (/hydrat|didn't match/i.test(text)) errors.push(text);
  });
  act(() => {
    hydrateRoot(container, tree, { onRecoverableError: (e) => errors.push(e) });
  });
  consoleError.mockRestore();
  container.remove();
  if (serverNow !== undefined) vi.useRealTimers();
  return Promise.resolve(errors);
}
