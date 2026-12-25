import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { pgErrorCode } from "@/lib/pgErrorCode";
import { err, ok, type Result } from "@/types/result";
import { type Booked, findRepeat } from "./bookingInsert";
import { type BookingRequest, type ParsedBooking, parseBookingRequest } from "./bookingRequest";
import { bookInTransaction, slotRequestFor } from "./bookingTransaction";
import { checkEmailCode } from "./emailCodeStore";
import { busyWindow, googleTimes, type SchedulingDeps } from "./offered";
import { loadPublicLink, type PublicLink } from "./publicLink";
import type { BookingViewSource } from "./publicView";

export type { BookingRequest };

const PG_UNIQUE_VIOLATION = "23505";
const IDEMPOTENCY_KEY_CONSTRAINT = "scheduling_bookings_idempotency_key_unique";

function isKeyCollision(error: unknown): boolean {
  if (pgErrorCode(error) !== PG_UNIQUE_VIOLATION || !(error instanceof Error)) return false;
  const { cause } = error;
  if (typeof cause !== "object" || cause === null || !("constraint" in cause)) return false;
  return cause.constraint === IDEMPOTENCY_KEY_CONSTRAINT;
}

async function bookOnLink(
  db: Db,
  deps: SchedulingDeps,
  { share, link, host }: PublicLink,
  request: ParsedBooking,
  signal: AbortSignal,
): Promise<Result<Booked, AppError>> {
  const key = request.idempotencyKey;
  const repeat = await findRepeat(db, share.id, key, signal);
  if (!repeat.ok) return repeat;
  if (repeat.value !== null) return ok(repeat.value);
  const { email, code } = request;
  const verified = link.requiresEmailCode
    ? await checkEmailCode(db, { linkId: link.id, email, code, now: deps.now() }, signal)
    : ok(null);
  if (!verified.ok) return verified;
  const slot = slotRequestFor(link, host.id, request.start);
  const google = await googleTimes(deps, { ...slot, own: null, fresh: true }, signal);
  if (!google.ok) {
    const made = await findRepeat(db, share.id, key, signal);
    if (!made.ok) return made;
    return made.value === null ? google : ok(made.value);
  }
  const attempt = {
    share,
    host,
    request,
    emailCodeId: verified.value,
    google: google.value,
    asked: busyWindow(slot),
    now: deps.now,
  };
  try {
    return await db.transaction((tx) => bookInTransaction(tx, attempt, signal));
  } catch (error) {
    if (!isKeyCollision(error)) throw error;
    return err(new AppError(ERROR_IDS.SCHED_INPUT_INVALID, "idempotency key already used"));
  }
}

type BookedOnLink = Booked & Pick<BookingViewSource, "link" | "host" | "hostName" | "schedulerOn">;

export async function book(
  db: Db,
  deps: SchedulingDeps,
  token: string,
  request: unknown,
  signal: AbortSignal,
): Promise<Result<BookedOnLink, AppError>> {
  signal.throwIfAborted();
  const parsed = parseBookingRequest(request);
  if (!parsed.ok) return parsed;
  const found = await loadPublicLink(db, token, signal);
  if (!found.ok) return found;
  const made = await bookOnLink(db, deps, found.value, parsed.value, signal);
  if (!made.ok) return made;
  const { link, host } = found.value;
  return ok({ ...made.value, link, host, hostName: host.name, schedulerOn: true });
}
