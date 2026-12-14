import type { AppError } from "@/constants/errorIds";
import { pgErrorCode } from "@/lib/pgErrorCode";
import { ok, type Result } from "@/types/result";
import {
  type ApplyArgs,
  type ApplyContext,
  applyOne,
  loadApplyContext,
  notifyArrivals,
} from "./applyCore";
import type { ParsedMessage } from "./mimeParse";
import type { MailProvider } from "./provider/types";

export type { ApplyArgs } from "./applyCore";

const PER_MESSAGE_DATA_ERROR_CLASSES = ["22", "23", "54"];

function isPerMessageDataError(error: unknown): boolean {
  const code = pgErrorCode(error);
  return code !== undefined && PER_MESSAGE_DATA_ERROR_CLASSES.includes(code.slice(0, 2));
}

async function applyOrSkip(
  args: ApplyArgs,
  ctx: ApplyContext,
  parsed: ParsedMessage,
): Promise<boolean> {
  try {
    return await applyOne(args, ctx, parsed);
  } catch (error) {
    if (args.signal.aborted || !isPerMessageDataError(error)) throw error;
    console.warn("[email] skipping message that failed to apply", {
      providerMessageId: parsed.providerMessageId,
      code: pgErrorCode(error),
    });
    return false;
  }
}

export async function applyMessageIds(
  args: ApplyArgs & { provider: MailProvider },
  ids: string[],
): Promise<Result<number, AppError>> {
  args.signal.throwIfAborted();
  const ctx = await loadApplyContext(args);
  if (ctx === null) return ok(0);
  let applied = 0;
  for (const id of ids) {
    const fetched = await args.provider.fetchParsed({ id, signal: args.signal });
    if (!fetched.ok) return fetched;
    if (fetched.value === null) continue;
    if (await applyOrSkip(args, ctx, fetched.value)) applied += 1;
  }
  await notifyArrivals(args.db, ctx.arrivals, args.signal);
  return ok(applied);
}

export async function applyParsedMessages(
  args: ApplyArgs,
  messages: ParsedMessage[],
): Promise<Result<number, AppError>> {
  args.signal.throwIfAborted();
  const ctx = await loadApplyContext(args);
  if (ctx === null) return ok(0);
  let applied = 0;
  for (const parsed of messages) {
    if (await applyOrSkip(args, ctx, parsed)) applied += 1;
  }
  await notifyArrivals(args.db, ctx.arrivals, args.signal);
  return ok(applied);
}
