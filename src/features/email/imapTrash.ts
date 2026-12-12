import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";

export interface TrashSession {
  supportsMove: boolean;
  supportsUidPlus: boolean;
  searchByThread(
    folder: string,
    rootMessageId: string,
    signal: AbortSignal,
  ): Promise<Result<number[], AppError>>;
  moveTo(
    folder: string,
    uids: number[],
    target: string,
    signal: AbortSignal,
  ): Promise<Result<void, AppError>>;
  copyTo(
    folder: string,
    uids: number[],
    target: string,
    signal: AbortSignal,
  ): Promise<Result<void, AppError>>;
  addFlags(
    folder: string,
    uids: number[],
    flags: string[],
    signal: AbortSignal,
  ): Promise<Result<void, AppError>>;
  expunge(folder: string, uids: number[], signal: AbortSignal): Promise<Result<void, AppError>>;
}

export interface TrashThreadArgs {
  inboxFolder: string;
  trashFolder: string | null;
  rootMessageId: string;
}

async function copyAndExpunge(
  session: TrashSession,
  args: TrashThreadArgs,
  uids: number[],
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  const copied = await session.copyTo(args.inboxFolder, uids, args.trashFolder ?? "", signal);
  signal.throwIfAborted();
  if (!copied.ok) return copied;
  const flagged = await session.addFlags(args.inboxFolder, uids, ["\\Deleted"], signal);
  signal.throwIfAborted();
  if (!flagged.ok) return flagged;
  return session.expunge(args.inboxFolder, uids, signal);
}

export async function trashImapThread(
  session: TrashSession,
  args: TrashThreadArgs,
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  if (args.trashFolder === null) {
    return err(new AppError(ERROR_IDS.IMAP_SENT_FOLDER_MISSING, "mailbox has no Trash folder", {}));
  }
  if (!session.supportsMove && !session.supportsUidPlus) {
    return err(
      new AppError(
        ERROR_IDS.IMAP_OPERATION_UNAVAILABLE,
        "imap cannot expunge specific messages without UIDPLUS",
        { folder: args.inboxFolder },
      ),
    );
  }
  const found = await session.searchByThread(args.inboxFolder, args.rootMessageId, signal);
  signal.throwIfAborted();
  if (!found.ok) return found;
  if (found.value.length === 0) return ok(undefined);
  if (session.supportsMove) {
    return session.moveTo(args.inboxFolder, found.value, args.trashFolder, signal);
  }
  return copyAndExpunge(session, args, found.value, signal);
}
