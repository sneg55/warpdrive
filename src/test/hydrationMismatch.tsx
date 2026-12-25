import { act, type ReactElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { vi } from "vitest";

export interface HydrationEnvironment {
  serverZone: string;
  clientZone: string;
  serverNow?: Date;
  clientNow?: Date;
}

export interface HydratedPage {
  html: string;
  container: HTMLElement;
  errors: unknown[];
  close: () => void;
}

export function hydratePage(
  tree: ReactElement,
  { serverZone, clientZone, serverNow, clientNow }: HydrationEnvironment,
): HydratedPage {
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
  const roots: Root[] = [];
  act(() => {
    roots.push(hydrateRoot(container, tree, { onRecoverableError: (e) => errors.push(e) }));
  });
  consoleError.mockRestore();
  const close = () => {
    act(() => {
      for (const root of roots) root.unmount();
    });
    container.remove();
    if (serverNow !== undefined) vi.useRealTimers();
  };
  return { html, container, errors, close };
}

export function hydrationErrors(
  tree: ReactElement,
  environment: HydrationEnvironment,
): Promise<unknown[]> {
  const page = hydratePage(tree, environment);
  page.close();
  return Promise.resolve(page.errors);
}
