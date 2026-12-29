import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, type Result } from "@/types/result";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

class ResultRollback extends Error {
  constructor(readonly error: AppError) {
    super("transaction rolled back by an error result");
  }
}

export async function resultTransaction<T>(
  db: DbOrTx,
  run: (tx: Tx) => Promise<Result<T, AppError>>,
): Promise<Result<T, AppError>> {
  try {
    return await db.transaction(async (tx) => {
      const result = await run(tx);
      if (!result.ok) throw new ResultRollback(result.error);
      return result;
    });
  } catch (e) {
    if (e instanceof ResultRollback) return err(e.error);
    throw e;
  }
}
