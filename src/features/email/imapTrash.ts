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
  sentFolder: string | null;
  trashFolder: string | null;
  rootMessageId: string;
}

async function copyAndExpunge(
  session: TrashSession,
  sourceFolder: string,
  trashFolder: string,
  uids: number[],
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  const copied = await session.copyTo(sourceFolder, uids, trashFolder, signal);
  signal.throwIfAborted();
  if (!copied.ok) return copied;
  const flagged = await session.addFlags(sourceFolder, uids, ["\\Deleted"], signal);
  signal.throwIfAborted();
  if (!flagged.ok) return flagged;
  return session.expunge(sourceFolder, uids, signal);
}

async function trashFolderThread(
  session: TrashSession,
  folder: string,
  trashFolder: string,
  uids: number[],
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  if (session.supportsMove) {
    return session.moveTo(folder, uids, trashFolder, signal);
  }
  return copyAndExpunge(session, folder, trashFolder, uids, signal);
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
  const folders =
    args.sentFolder === null || args.sentFolder === args.inboxFolder
      ? [args.inboxFolder]
      : [args.inboxFolder, args.sentFolder];
  for (const folder of folders) {
    const found = await session.searchByThread(folder, args.rootMessageId, signal);
    signal.throwIfAborted();
    if (!found.ok) return found;
    if (found.value.length === 0) continue;
    const trashed = await trashFolderThread(session, folder, args.trashFolder, found.value, signal);
    signal.throwIfAborted();
    if (!trashed.ok) return trashed;
  }
  return ok(undefined);
}
