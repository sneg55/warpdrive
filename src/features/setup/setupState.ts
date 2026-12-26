import { and, count, eq, inArray, isNull } from "drizzle-orm";
import type { ImportSource } from "@/constants/importSources";
import { type ImportStatus, UNDOABLE_IMPORT_STATUSES } from "@/constants/importStatus";
import { SETUP_STEPS, type SetupStep } from "@/constants/setup";
import type { Db } from "@/db/client";
import { importBatches, settings, users } from "@/db/schema";
import type { ImportTarget } from "@/features/import/wizardState";
import type { PermSetUser } from "@/features/permissions/effective";

const PIPEDRIVE_IMPORT_ORDER = [
  "organization",
  "person",
  "lead",
  "deal",
  "activity",
  "note",
] as const satisfies readonly ImportTarget[];

export type SetupStepStatus = "open" | "marked" | "automatic";
export type SetupFileStatus = "missing" | "partial" | "imported";

export interface SetupFile {
  target: ImportTarget;
  status: SetupFileStatus;
}

export interface SetupState {
  steps: Record<SetupStep, SetupStepStatus>;
  files: SetupFile[];
  hasTeammates: boolean;
  done: number;
  finished: boolean;
  hidden: boolean;
}

interface LandedBatch {
  source: ImportSource;
  target: string;
  status: ImportStatus;
}

async function readSetupRow(db: Db, signal: AbortSignal) {
  signal.throwIfAborted();
  const [row] = await db
    .select({
      marked: settings.setupMarkedSteps,
      finishedAt: settings.setupFinishedAt,
      hiddenAt: settings.setupHiddenAt,
    })
    .from(settings)
    .where(eq(settings.id, true));
  signal.throwIfAborted();
  return row ?? { marked: {}, finishedAt: null, hiddenAt: null };
}

type SetupRow = Awaited<ReturnType<typeof readSetupRow>>;

async function landedBatches(db: Db, signal: AbortSignal): Promise<LandedBatch[]> {
  signal.throwIfAborted();
  const rows = await db
    .selectDistinct({
      source: importBatches.source,
      target: importBatches.targetEntity,
      status: importBatches.status,
    })
    .from(importBatches)
    .where(
      and(
        inArray(importBatches.status, [...UNDOABLE_IMPORT_STATUSES]),
        isNull(importBatches.undoneAt),
      ),
    );
  signal.throwIfAborted();
  return rows;
}

async function hasSecondActiveUser(db: Db, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted();
  const [row] = await db.select({ n: count() }).from(users).where(eq(users.isActive, true));
  signal.throwIfAborted();
  return (row?.n ?? 0) > 1;
}

function fileStatus(batches: LandedBatch[], target: ImportTarget): SetupFileStatus {
  const own = batches.filter((b) => b.source === "pipedrive" && b.target === target);
  if (own.some((b) => b.status === "completed")) return "imported";
  return own.length > 0 ? "partial" : "missing";
}

function stepStatus(row: SetupRow, step: SetupStep, automatic: boolean): SetupStepStatus {
  if (automatic) return "automatic";
  return row.marked[step] === true ? "marked" : "open";
}

async function recordFinished(db: Db, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  await db
    .update(settings)
    .set({ setupFinishedAt: new Date() })
    .where(and(eq(settings.id, true), isNull(settings.setupFinishedAt)));
}

async function resolveSetup(db: Db, row: SetupRow, signal: AbortSignal): Promise<SetupState> {
  const batches = await landedBatches(db, signal);
  const hasTeammates = await hasSecondActiveUser(db, signal);
  const files = PIPEDRIVE_IMPORT_ORDER.map((target) => ({
    target,
    status: fileStatus(batches, target),
  }));
  const dataArrived =
    files.every((f) => f.status === "imported") ||
    batches.some((b) => b.source === "csv" && b.status === "completed");
  const steps: Record<SetupStep, SetupStepStatus> = {
    currency: stepStatus(row, "currency", false),
    stages: stepStatus(row, "stages", false),
    team: stepStatus(row, "team", hasTeammates),
    data: stepStatus(row, "data", dataArrived),
  };
  const done = SETUP_STEPS.filter((step) => steps[step] !== "open").length;
  const allDone = done === SETUP_STEPS.length;
  if (allDone && row.finishedAt === null) await recordFinished(db, signal);
  return {
    steps,
    files,
    hasTeammates,
    done,
    finished: allDone || row.finishedAt !== null,
    hidden: row.hiddenAt !== null,
  };
}

export async function loadSetup(db: Db, signal: AbortSignal): Promise<SetupState> {
  return resolveSetup(db, await readSetupRow(db, signal), signal);
}

export async function openSetupFor(
  db: Db,
  actor: PermSetUser | null,
  signal: AbortSignal,
): Promise<SetupState | null> {
  if (actor?.type !== "admin") return null;
  const row = await readSetupRow(db, signal);
  if (row.finishedAt !== null || row.hiddenAt !== null) return null;
  const state = await resolveSetup(db, row, signal);
  return state.finished ? null : state;
}
