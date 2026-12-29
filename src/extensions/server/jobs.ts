import type { PgBoss } from "pg-boss";

export const registerExtensionJobs: (boss: PgBoss) => Promise<void> = () => Promise.resolve();
