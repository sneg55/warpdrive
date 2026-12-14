import { PgBoss } from "pg-boss";
import { ERROR_IDS } from "@/constants/errorIds";

export function createBoss(databaseUrl: string): PgBoss {
  const boss = new PgBoss(databaseUrl);
  boss.on("error", (cause: unknown) => {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error(`[${ERROR_IDS.JOBS_BOSS_ERROR}] pg-boss error event: ${message}`);
  });
  return boss;
}
