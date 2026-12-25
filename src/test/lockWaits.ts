import type { Pool } from "pg";
import { expect, vi } from "vitest";

const LOCK_WAITS =
  "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'";

export async function someoneWaitsForALock(pool: Pool): Promise<void> {
  await vi.waitFor(
    async () => {
      expect((await pool.query(LOCK_WAITS)).rowCount).toBeGreaterThan(0);
    },
    { timeout: 10_000, interval: 20 },
  );
}
