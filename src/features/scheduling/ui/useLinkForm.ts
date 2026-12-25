"use client";
import { useState } from "react";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";
import { createLinkAction, updateLinkAction } from "../actions";
import type { SavedLink } from "../linkSummary";
import { LINK_SAVE_COPY } from "./failureCopy";
import { type LinkDraft, toLinkInput } from "./linkDraft";
import { dayProblems, hasProblems, type LinkProblems, problemsIn } from "./linkProblems";
import { SCHEDULER_STRINGS } from "./strings";
import type { LinkEditorMode } from "./useLinkSeed";

export interface LinkForm {
  draft: LinkDraft;
  change: (patch: Partial<LinkDraft>) => void;
  setTimeUncommitted: (differs: boolean) => void;
  problems: LinkProblems;
  message: string | null;
  refusedSaves: number;
  dirty: boolean;
  pending: boolean;
  save: () => Promise<void>;
}

function knownFromTheStart(draft: LinkDraft): LinkProblems {
  const askForType = draft.typeWasArchived && draft.activityTypeId === "";
  return {
    fields: askForType ? { activityTypeId: SCHEDULER_STRINGS.problems.archivedType } : {},
    days: dayProblems(draft),
    questions: {},
  };
}

export function useLinkForm({
  mode,
  seed,
  onSaved,
}: {
  mode: LinkEditorMode;
  seed: LinkDraft;
  onSaved: (link: SavedLink) => void;
}): LinkForm {
  const utils = trpc.useUtils();
  const [opened] = useState(seed);
  const [draft, setDraft] = useState(seed);
  const [timeUncommitted, setTimeUncommitted] = useState(false);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [refusedSaves, setRefusedSaves] = useState(0);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const problems =
    checkedAt === null
      ? knownFromTheStart(draft)
      : problemsIn(draft, { now: checkedAt, keptStarts: opened.offeredStarts });
  const blocked = checkedAt !== null && hasProblems(problems);

  async function save(): Promise<void> {
    const now = new Date();
    setCheckedAt(now);
    setFailure(null);
    if (hasProblems(problemsIn(draft, { now, keptStarts: opened.offeredStarts }))) {
      setRefusedSaves((count) => count + 1);
      return;
    }
    setPending(true);
    const input = toLinkInput(draft);
    const result = await settleAction(() =>
      mode.type === "create"
        ? createLinkAction(input, readCsrfToken())
        : updateLinkAction({ id: mode.id, input }, readCsrfToken()),
    );
    setPending(false);
    void utils.scheduling.links.invalidate();
    if (!result.ok) {
      setFailure(actionFailureMessage(LINK_SAVE_COPY, result.error));
      return;
    }
    void utils.scheduling.link.invalidate({ id: result.value.id });
    onSaved(result.value);
  }

  return {
    draft,
    change: (patch) => setDraft((before) => ({ ...before, ...patch })),
    problems,
    message: failure ?? (blocked ? SCHEDULER_STRINGS.editor.fixFields : null),
    refusedSaves,
    setTimeUncommitted,
    dirty: timeUncommitted || JSON.stringify(draft) !== JSON.stringify(opened),
    pending,
    save,
  };
}
