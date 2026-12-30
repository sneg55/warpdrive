import { PgBoss } from "pg-boss";
import { ERROR_IDS } from "@/constants/errorIds";

export function createBoss(connectionString: string, max: number): PgBoss {
  const boss = new PgBoss({ connectionString, max });
  boss.on("error", (cause: unknown) => {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error(`[${ERROR_IDS.JOBS_BOSS_ERROR}] pg-boss error event: ${message}`);
  });
  return boss;
}
