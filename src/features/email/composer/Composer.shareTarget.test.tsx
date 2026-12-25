// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LINK_ID,
  linkItem,
  resetServer,
  server,
  stubBrowserApis,
} from "@/features/scheduling/ui/schedulerTestKit";
import {
  actions,
  DEAL_ID,
  openMenu,
  PERSON_ID,
  SHARED_URL,
  withZone,
} from "@/features/scheduling/ui/shareTestKit";

const seen = vi.hoisted(() => ({
  merge: vi.fn<(input: unknown) => void>(),
  save: vi.fn<(csrf: unknown, input: unknown) => void>(),
  send: vi.fn<(csrf: unknown, input: unknown) => void>(),
}));

vi.mock("@/lib/trpc-client", async () => {
  const { trpcMock } = await import("@/features/scheduling/ui/schedulerTestKit");
  const none = { useQuery: () => ({ data: [] }) };
  return {
    trpc: {
      ...trpcMock.trpc,
      email: {
        templates: { list: none, get: { useQuery: () => ({ data: undefined }) } },
        mergeContext: {
          useQuery: (input: unknown) => {
            seen.merge(input);
            return { data: {}, isPending: false };
          },
        },
        signatures: { list: none },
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
vi.mock("@/features/email/actions", () => ({
  sendEmail: (csrf: unknown, input: unknown) => {
    seen.send(csrf, input);
    return Promise.resolve({ ok: true, value: {} });
  },
}));
vi.mock("@/features/email/folderActions", () => ({
  saveDraftAction: (csrf: unknown, input: unknown) => {
    seen.save(csrf, input);
    return Promise.resolve({ ok: true, value: { id: "draft-1" } });
  },
  deleteDraftAction: () => Promise.resolve({ ok: true }),
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));

import { Composer } from "./Composer";

const TARGET = { dealId: DEAL_ID, personId: PERSON_ID };
const AUTOSAVE_WAIT = { timeout: 4000 };

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  server.answers.links = { data: [linkItem()] };
  actions.shareLinkAction.mockResolvedValue({ ok: true, value: { url: SHARED_URL } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

async function reply(shareTarget?: typeof TARGET) {
  render(
    withZone(
      <Composer
        accountId="a1"
        threadId="t1"
        shareTarget={shareTarget}
        prefill={{ to: ["jane@example.com"], subject: "Re: Hi", bodyHtml: "<p>Hello</p>" }}
      />,
    ),
  );
  await waitFor(() => expect(document.querySelector(".ProseMirror")).not.toBeNull());
}

async function outgoing(shareTarget?: typeof TARGET) {
  await reply(shareTarget);
  await waitFor(() => expect(seen.save).toHaveBeenCalled(), AUTOSAVE_WAIT);
  await userEvent.click(screen.getByRole("button", { name: /^send$/i }));
  await waitFor(() => expect(seen.send).toHaveBeenCalled());
  const sent = { ...(seen.send.mock.lastCall?.[1] as object), idempotencyKey: "any" };
  return {
    saved: seen.save.mock.calls[0]?.[1],
    sent,
    merged: seen.merge.mock.lastCall?.[0],
  };
}

describe("Composer, the record a meeting link is shared with", () => {
  it("shares with the share target, leaving out what the sender cannot see", async () => {
    await reply(TARGET);
    await openMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: /Intro call/ }));

    await waitFor(() => expect(actions.shareLinkAction).toHaveBeenCalled());
    expect(actions.shareLinkAction).toHaveBeenCalledWith(
      { linkId: LINK_ID, ...TARGET, omitHidden: true },
      "csrf",
    );
  });

  it("changes nothing about autosave, send or merge fields", async () => {
    const without = await outgoing();
    cleanup();
    seen.save.mockClear();
    seen.send.mockClear();
    const withTarget = await outgoing(TARGET);

    expect(withTarget).toEqual(without);
    expect(withTarget.saved).toMatchObject({ linkDealId: null, linkPersonId: null });
    expect(withTarget.merged).toMatchObject({ dealId: null, personId: null });
  }, 15_000);
});
