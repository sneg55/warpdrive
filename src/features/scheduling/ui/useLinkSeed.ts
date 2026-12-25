"use client";
import { ERROR_IDS } from "@/constants/errorIds";
import { trpc } from "@/lib/trpc-client";
import { useViewerZone } from "@/lib/useViewerZone";
import { draftOfLink, type LinkDraft, type LinkKind, newDraft } from "./linkDraft";

const MEETING_TYPE_KEY = "meeting";

export type LinkEditorMode = { type: "create"; kind: LinkKind } | { type: "edit"; id: string };

export interface ActivityTypeOption {
  id: string;
  key: string;
  name: string;
}

export type LinkSeed =
  | { state: "loading" | "gone" }
  | { state: "failed"; tryAgain: () => void }
  | { state: "ready"; draft: LinkDraft; types: ActivityTypeOption[]; zone: string };

function neverLoaded(query: { isError: boolean; data: unknown }): boolean {
  return query.isError && query.data === undefined;
}

export function useLinkSeed(mode: LinkEditorMode): LinkSeed {
  const zone = useViewerZone();
  const editing = mode.type === "edit";
  const types = trpc.activities.listTypes.useQuery();
  const defaults = trpc.scheduling.linkDefaults.useQuery(undefined, { enabled: !editing });
  const link = trpc.scheduling.link.useQuery(
    { id: editing ? mode.id : "" },
    { enabled: editing, staleTime: 0, gcTime: 0, retry: false },
  );

  const failed = [types, defaults, link].filter(neverLoaded);
  if (failed.includes(link) && link.error?.message === ERROR_IDS.SCHED_LINK_NOT_FOUND) {
    return { state: "gone" };
  }
  if (failed.length > 0) {
    return {
      state: "failed",
      tryAgain: () => {
        for (const query of failed) void query.refetch();
      },
    };
  }
  if (zone === null || types.data === undefined) return { state: "loading" };
  const shared = { state: "ready", types: types.data, zone } as const;
  if (editing) {
    return link.data === undefined
      ? { state: "loading" }
      : { ...shared, draft: draftOfLink(link.data) };
  }
  if (defaults.data === undefined) return { state: "loading" };
  const meeting = types.data.find((type) => type.key === MEETING_TYPE_KEY);
  const { companyName } = defaults.data;
  return {
    ...shared,
    draft: newDraft(mode.kind, {
      companyName,
      activityTypeId: meeting?.id ?? null,
      timeZone: zone,
    }),
  };
}
