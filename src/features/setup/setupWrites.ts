import { sql } from "drizzle-orm";
import type { SetupStep } from "@/constants/setup";
import type { Db } from "@/db/client";
import { settings } from "@/db/schema";
import { loadSetup } from "./setupState";

export async function markSetupStep(
  db: Db,
  step: SetupStep,
  done: boolean,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const mark = { [step]: true } as const;
  const marked = settings.setupMarkedSteps;
  await db
    .insert(settings)
    .values({ id: true, setupMarkedSteps: done ? mark : {} })
    .onConflictDoUpdate({
      target: settings.id,
      set: {
        setupMarkedSteps: done
          ? sql`${marked} || ${JSON.stringify(mark)}::jsonb`
          : sql`${marked} - ${step}::text`,
      },
    });
  await loadSetup(db, signal);
}

export async function hideSetup(db: Db, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const hiddenAt = new Date();
  await db
    .insert(settings)
    .values({ id: true, setupHiddenAt: hiddenAt })
    .onConflictDoUpdate({ target: settings.id, set: { setupHiddenAt: hiddenAt } });
  signal.throwIfAborted();
}
