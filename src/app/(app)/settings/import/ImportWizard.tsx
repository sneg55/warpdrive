"use client";
import { useReducer, useState } from "react";
import { ERROR_IDS } from "@/constants/errorIds";
import { STRINGS } from "@/constants/strings";
import { commitBatchAction, setMappingAction } from "@/features/import/actions";
import { eligibleFields } from "@/features/import/eligibleFields";
import type { MappableEntity } from "@/features/import/importFields";
import { withSessionDefs } from "@/features/import/sessionDefs";
import type { SuggestContext } from "@/features/import/wizardSeed";
import {
  buildColumnMapping,
  type ImportTarget,
  initialWizardState,
  type WizardStart,
  wizardReducer,
} from "@/features/import/wizardState";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { trpc } from "@/lib/trpc-client";
import type { CustomFieldDef } from "@/types/customFields";
import { asClientError, type ReportedError } from "@/types/reportedError";
import { assertNever } from "@/types/result";
import { readCsrfToken } from "@/utils/csrfCookie";
import { CommitStep } from "./CommitStep";
import { type HiddenBuiltinsMap, MapStep } from "./MapStep";
import { PhaseWait } from "./PhaseWait";
import { PreviewStep } from "./PreviewStep";
import { UploadStep } from "./UploadStep";
import { WizardStepper } from "./WizardStepper";

const IMP = STRINGS.settings.importer;

function importErrorText(error: ReportedError): string {
  const client = asClientError(error);
  return client?.id === ERROR_IDS.PERM_DENIED
    ? deniedContent(client.denial).body
    : IMP.errorGeneric;
}

export interface ImportWizardProps {
  personDefs: CustomFieldDef[];
  orgDefs: CustomFieldDef[];
  dealDefs: CustomFieldDef[];
  activityDefs: CustomFieldDef[];
  leadDefs: CustomFieldDef[];
  hiddenBuiltins?: Partial<Record<MappableEntity, readonly string[]>>;
  canCreateFields?: boolean;
  start?: WizardStart;
  backToSetup?: boolean;
}

function defsForTarget(props: ImportWizardProps, target: ImportTarget): CustomFieldDef[] {
  switch (target) {
    case "person":
      return props.personDefs;
    case "organization":
      return props.orgDefs;
    case "deal":
      return props.dealDefs;
    case "activity":
      return props.activityDefs;
    case "lead":
      return props.leadDefs;
    case "note":
      return [];
    default:
      return assertNever(target);
  }
}

export function ImportWizard(props: ImportWizardProps): React.ReactNode {
  const [state, dispatch] = useReducer(wizardReducer, props.start, initialWizardState);
  const [error, setError] = useState<ReportedError | null>(null);
  const [busy, setBusy] = useState(false);
  const [createdDefs, setCreatedDefs] = useState<CustomFieldDef[]>([]);
  const utils = trpc.useUtils();
  const batchId = state.batchId;
  const defs = withSessionDefs(defsForTarget(props, state.target), createdDefs, state.target);
  const hiddenBuiltins: HiddenBuiltinsMap = Object.fromEntries(
    Object.entries(props.hiddenBuiltins ?? {}).map(([entity, keys]) => [
      entity as MappableEntity,
      new Set(keys),
    ]),
  );

  const suggest: SuggestContext = {
    eligible: eligibleFields(state.target, state.source, hiddenBuiltins),
    defs,
  };

  async function saveAndValidate(): Promise<void> {
    if (state.batchId === null) return;
    setBusy(true);
    setError(null);
    const m = await setMappingAction(
      { batchId: state.batchId, mapping: buildColumnMapping(state) },
      readCsrfToken(),
    );
    setBusy(false);
    if (m.ok === false) {
      setError(m.error);
      return;
    }
    dispatch({ type: "goto", step: "validating" });
  }

  async function commit(): Promise<void> {
    if (state.batchId === null) return;
    setBusy(true);
    setError(null);
    const r = await commitBatchAction({ batchId: state.batchId }, readCsrfToken());
    setBusy(false);
    if (r.ok === false) {
      setError(r.error);
      return;
    }
    dispatch({ type: "goto", step: "commit" });
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-display font-[450] leading-tight tracking-tight">{IMP.title}</h1>
        <p className="text-sm text-muted-foreground">{IMP.subtitle}</p>
      </div>

      <WizardStepper step={state.step} />

      {error !== null && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {importErrorText(error)}
        </p>
      )}

      <div className="rounded-lg border bg-card p-5 sm:p-6">
        {state.step === "upload" && (
          <UploadStep state={state} dispatch={dispatch} busy={busy} onError={setError} />
        )}
        {state.step === "preparing" && batchId !== null && (
          <PhaseWait
            batchId={batchId}
            until="mapping_ready"
            label={IMP.importing}
            onReady={(b) => {
              if (b.headers !== null) {
                dispatch({
                  type: "prepared",
                  headers: b.headers,
                  totalRows: b.totalRows,
                  previewRows: b.previewRows ?? [],
                  suggest,
                });
              }
            }}
            onError={setError}
          />
        )}
        {state.step === "map" && (
          <MapStep
            state={state}
            dispatch={dispatch}
            defs={defs}
            hiddenBuiltins={hiddenBuiltins}
            busy={busy}
            onContinue={() => void saveAndValidate()}
            canCreateFields={props.canCreateFields === true}
            onFieldCreated={(def) => setCreatedDefs((prev) => [...prev, def])}
          />
        )}
        {state.step === "validating" && batchId !== null && (
          <PhaseWait
            batchId={batchId}
            until="ready"
            label={IMP.importing}
            onReady={(b) => {
              void utils.import.listRows.invalidate({ batchId });
              dispatch({
                type: "validated",
                validation: { valid: b.validRows, invalid: b.errorRows },
              });
            }}
            onError={setError}
          />
        )}
        {state.step === "preview" && batchId !== null && state.validation !== null && (
          <PreviewStep
            batchId={batchId}
            validation={state.validation}
            busy={busy}
            onCommit={() => void commit()}
            onBack={() => dispatch({ type: "goto", step: "map" })}
          />
        )}
        {state.step === "commit" && batchId !== null && (
          <CommitStep
            batchId={batchId}
            onReset={() => dispatch({ type: "reset", start: props.start })}
            backToSetup={props.backToSetup === true}
          />
        )}
      </div>
    </div>
  );
}
