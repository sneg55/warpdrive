import type { Instrumentation } from "next";
import { startAppBoss } from "@/jobs/appInstrumentation";
import { setBoss } from "@/jobs/boss";

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { captureRequestError } = await import("@/features/observability/requestError");
  captureRequestError(error, request, context);
};

export async function register(): Promise<void> {
  const runtime = process.env.NEXT_RUNTIME;
  if (runtime !== "nodejs") return;

  const { createBoss } = await import("@/jobs/createBoss");
  const { env } = await import("@/config/env");
  try {
    const boss = await startAppBoss({
      createBoss: () => createBoss(env.DATABASE_URL, env.DATABASE_POOL_MAX),
      setBoss,
    });
    if (env.NODE_ENV === "development") {
      const { registerImportWorkers } = await import("@/features/import/registerImportWorkers");
      await registerImportWorkers(boss);
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(
      `FATAL: app pg-boss failed to start; background jobs would silently no-op: ${message}`,
    );
    throw e;
  }
}
