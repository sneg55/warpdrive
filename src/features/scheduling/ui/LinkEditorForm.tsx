"use client";
import type React from "react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { SCHEDULING_LIMITS as LIMITS } from "@/constants/scheduling";
import { cn } from "@/lib/utils";
import type { SavedLink } from "../linkSummary";
import { DetailsFields } from "./DetailsFields";
import { FIELD_ATTRIBUTE, PROBLEM_ATTRIBUTE } from "./Field";
import { GeneralFields } from "./GeneralFields";
import { numberIn } from "./linkDraft";
import { SpecificTimesGrid } from "./SpecificTimesGrid";
import { SCHEDULER_STRINGS } from "./strings";
import { useLinkForm } from "./useLinkForm";
import type { LinkEditorMode, LinkSeed } from "./useLinkSeed";

const T = SCHEDULER_STRINGS.editor;

function focusFirstProblem(body: HTMLElement | null): void {
  const problem = body?.querySelector<HTMLElement>(`[${PROBLEM_ATTRIBUTE}]`);
  const control = problem
    ?.closest(`[${FIELD_ATTRIBUTE}]`)
    ?.querySelector<HTMLElement>("[aria-invalid=true]");
  (control ?? problem)?.focus();
  problem?.scrollIntoView({ block: "nearest" });
}

function drawnDuration(typed: string): number {
  const minutes = numberIn(typed);
  const valid = minutes >= LIMITS.durationMinMinutes && minutes <= LIMITS.durationMaxMinutes;
  return valid ? minutes : LIMITS.durationDefaultMinutes;
}

export function LinkEditorForm({
  mode,
  seed,
  onChanged,
  onCancel,
  onSaved,
}: {
  mode: LinkEditorMode;
  seed: Extract<LinkSeed, { state: "ready" }>;
  onChanged: (state: { dirty: boolean; pending: boolean }) => void;
  onCancel: () => void;
  onSaved: (link: SavedLink) => void;
}): React.ReactNode {
  const form = useLinkForm({ mode, seed: seed.draft, onSaved });
  const { draft, change, problems, message, refusedSaves, dirty, pending } = form;
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => onChanged({ dirty, pending }), [onChanged, dirty, pending]);
  useEffect(() => {
    if (refusedSaves > 0) focusFirstProblem(bodyRef.current);
  }, [refusedSaves]);

  return (
    <>
      <div
        ref={bodyRef}
        className={cn(
          "grid min-h-0 flex-1 divide-x",
          draft.kind === "general"
            ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
            : "grid-cols-[minmax(0,1fr)_20rem]",
        )}
      >
        <div className="min-h-0 overflow-y-auto px-5 py-4">
          {draft.kind === "general" ? (
            <GeneralFields form={form} />
          ) : (
            <SpecificTimesGrid
              linkId={mode.type === "edit" ? mode.id : null}
              zone={seed.zone}
              durationMinutes={drawnDuration(draft.duration)}
              starts={draft.offeredStarts}
              problem={problems.fields.offeredStarts}
              onChange={(offeredStarts) => change({ offeredStarts })}
            />
          )}
        </div>
        <div className="min-h-0 overflow-y-auto px-5 py-4">
          <DetailsFields form={form} types={seed.types} />
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 border-t px-5 py-3">
        {message !== null && (
          <p role="alert" className="mr-auto text-sm text-destructive">
            {message}
          </p>
        )}
        <Button variant="outline" size="sm" disabled={pending} onClick={onCancel}>
          {T.cancel}
        </Button>
        <Button size="sm" disabled={pending} onClick={() => void form.save()}>
          {pending ? T.saving : T.save}
        </Button>
      </div>
    </>
  );
}
