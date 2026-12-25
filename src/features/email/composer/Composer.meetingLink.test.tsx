// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Editor } from "@tiptap/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  linkItem,
  resetServer,
  server,
  stubBrowserApis,
} from "@/features/scheduling/ui/schedulerTestKit";
import {
  actions,
  DEAL_ID,
  offerATime,
  openMenu,
  SHARED_URL,
  withZone,
} from "@/features/scheduling/ui/shareTestKit";

const stored = vi.hoisted(() => ({
  signatures: [] as { id: string; name: string; isDefault: boolean; bodyHtml: string }[],
}));

vi.mock("@/lib/trpc-client", async () => {
  const { trpcMock } = await import("@/features/scheduling/ui/schedulerTestKit");
  const none = { useQuery: () => ({ data: [] }) };
  const trpc = trpcMock.trpc;
  return {
    trpc: {
      ...trpc,
      email: {
        templates: { list: none, get: { useQuery: () => ({ data: undefined }) } },
        mergeContext: { useQuery: () => ({ data: {}, isPending: false }) },
        signatures: { list: { useQuery: () => ({ data: stored.signatures }) } },
      },
      contacts: {
        listPeople: { useQuery: () => ({ data: { rows: [], total: 0 } }) },
        searchRecipients: none,
      },
    },
  };
});
vi.mock("@/features/scheduling/actions", async () => {
  return (await import("@/features/scheduling/ui/shareTestKit")).actions;
});
vi.mock("@/features/email/actions", () => ({ sendEmail: () => Promise.resolve({ ok: true }) }));
vi.mock("@/features/email/authoringActions", () => ({ saveDraft: vi.fn() }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({
  unstable_isUnrecognizedActionError: () => false,
  useRouter: () => ({ push: () => {} }),
}));

import { Composer } from "./Composer";

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  server.answers.links = { data: [linkItem()] };
  actions.shareLinkAction.mockResolvedValue({ ok: true, value: { url: SHARED_URL } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  stored.signatures = [];
});

const composer = (
  <Composer
    accountId="a1"
    context={{ kind: "deal", dealId: DEAL_ID, defaultTo: "sofia@x.com" }}
    prefill={{ subject: "Hello", bodyHtml: "<p>Pick a time, thanks</p><p>Regards, Nick</p>" }}
  />
);

const surface = () => document.querySelector<HTMLElement & { editor?: Editor }>(".ProseMirror");

async function ready(): Promise<Editor> {
  return waitFor(() => {
    const editor = surface()?.editor;
    if (editor === undefined) throw new Error("editor not ready");
    return editor;
  });
}

async function chooseIntro(): Promise<void> {
  await openMenu();
  await userEvent.click(screen.getByRole("menuitem", { name: /Intro call/ }));
}

describe("Composer, meeting links", () => {
  it("inserts the meeting name as a link at the cursor and keeps the body", async () => {
    render(withZone(composer));
    const editor = await ready();
    fireEvent.focus(editor.view.dom);
    act(() => void editor.commands.setTextSelection(14));
    await chooseIntro();

    await waitFor(() => expect(surface()?.querySelector("a")).not.toBeNull());
    const anchor = surface()?.querySelector("a");
    expect(anchor).toHaveAttribute("href", SHARED_URL);
    expect(anchor?.textContent).toBe("Intro call");
    expect(surface()?.textContent).toBe("Pick a time, Intro callthanksRegards, Nick");
    expect(actions.shareLinkAction).toHaveBeenCalledWith(
      expect.objectContaining({ dealId: DEAL_ID, personId: null }),
      "csrf",
    );
  });

  it("puts the link on its own line above the default signature", async () => {
    const signature = "<p>Regards</p><p>Nick</p>";
    stored.signatures = [{ id: "s1", name: "Default", isDefault: true, bodyHtml: signature }];
    render(withZone(<Composer accountId="a1" />));
    await ready();
    await waitFor(() => expect(surface()?.textContent).toBe("RegardsNick"));
    await chooseIntro();

    await waitFor(() => expect(surface()?.querySelector("a")).not.toBeNull());
    expect(surface()?.querySelector("p")?.textContent).toBe("Intro call");
    expect(surface()?.innerHTML.endsWith(signature)).toBe(true);
  });

  it("stays open with its draft while the editor is used and closed", async () => {
    const onOpenChange = vi.fn();
    render(
      withZone(
        <Sheet open onOpenChange={onOpenChange}>
          <SheetContent aria-describedby={undefined}>
            <SheetTitle>Deal</SheetTitle>
            {composer}
          </SheetContent>
        </Sheet>,
      ),
    );
    await ready();
    await userEvent.type(screen.getByPlaceholderText("Subject"), " there");
    await openMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Offer specific times" }));
    await screen.findByRole("button", { name: "Next week" });
    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("button", { name: "Next week" })).toBeNull());
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("Subject")).toHaveValue("Hello there");
    expect(surface()?.textContent).toContain("Regards, Nick");
  });

  it("inserts a link made from specific times", async () => {
    actions.createLinkAction.mockResolvedValue({
      ok: true,
      value: { id: "new-link", name: "Pricing review", url: SHARED_URL },
    });
    render(withZone(composer));
    await ready();
    await openMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Offer specific times" }));
    await offerATime("Pricing review");

    await waitFor(() => expect(surface()?.querySelector("a")).not.toBeNull());
    expect(surface()?.querySelector("a")?.textContent).toBe("Pricing review");
    expect(surface()?.textContent).toContain("Regards, Nick");
  });
});
