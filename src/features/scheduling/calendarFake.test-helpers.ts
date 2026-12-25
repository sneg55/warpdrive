import { AppError, ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import type { CalendarClient, CalendarEvent, EventBody } from "./google/client";
import type { Interval } from "./slots";

const GOOGLE_EVENT_ID = /^[0-9a-v]{5,1024}$/;

interface Conference {
  state: "none" | "ready" | "failed";
  pendingReads: number;
}

function refusal(id: ErrorId, status: number, reason: string) {
  return err(new AppError(id, "fake calendar refused", { status, reason }));
}

const badRequest = (reason: string) => refusal(ERROR_IDS.SCHED_CALENDAR_DENIED, 400, reason);

export function createFakeCalendar() {
  const events = new Map<string, EventBody>();
  const conferences = new Map<string, Conference>();
  const deleted = new Set<string>();
  const failures = new Map<string, AppError>();
  const busy: Interval[] = [];
  const calls: string[] = [];
  const sends: string[] = [];
  let pendingReads = 0;
  let refusing: "status" | "error" | null = null;

  function run<T>(method: string, signal: AbortSignal, act: () => Result<T, AppError>) {
    return Promise.resolve().then(() => {
      signal.throwIfAborted();
      calls.push(method);
      const failure = failures.get(method);
      failures.delete(method);
      return failure === undefined ? act() : err(failure);
    });
  }

  const gone = (id: string) =>
    deleted.has(id)
      ? refusal(ERROR_IDS.SCHED_EVENT_GONE, 410, "deleted")
      : refusal(ERROR_IDS.SCHED_EVENT_GONE, 404, "notFound");

  function view(id: string, pending: boolean): Result<CalendarEvent, AppError> {
    const state = conferences.get(id)?.state ?? "none";
    const conference = pending ? "pending" : state;
    const hangoutLink = conference === "ready" ? `https://meet.google.com/fake-${id}` : null;
    const held = events.get(id);
    return ok({
      id,
      status: "confirmed",
      hangoutLink,
      conference,
      summary: held?.summary ?? "",
      description: held?.description ?? "",
      location: held?.location ?? "",
      start: held?.start ?? null,
      end: held?.end ?? null,
    });
  }

  function write(id: string, body: EventBody): Result<CalendarEvent, AppError> {
    if (body.end <= body.start) return badRequest("timeRangeEmpty");
    if (body.meetRequestId !== null && refusing === "error") return badRequest("invalid");
    sends.push(events.has(id) ? "patch" : "insert");
    events.set(id, body);
    const current = conferences.get(id);
    if (body.meetRequestId !== null && (current === undefined || current.state === "none")) {
      const state = refusing === "status" ? "failed" : "ready";
      conferences.set(id, { state, pendingReads });
    }
    return view(id, (conferences.get(id)?.pendingReads ?? 0) > 0);
  }

  function drop(id: string): void {
    events.delete(id);
    conferences.delete(id);
    deleted.add(id);
  }

  function removeSending(id: string): void {
    sends.push("remove");
    drop(id);
  }

  function busyWithin(range: Interval): Result<Interval[], AppError> {
    if (range.end <= range.start) return badRequest("timeRangeEmpty");
    const held = [...events.values()].map(({ start, end }) => ({ start, end }));
    return ok([...busy, ...held].filter((b) => b.start < range.end && b.end > range.start));
  }

  const client: CalendarClient = {
    freeBusy: (range, signal) => run("freeBusy", signal, () => busyWithin(range)),
    get: (id, signal) =>
      run("get", signal, () => {
        if (!events.has(id)) return gone(id);
        const conference = conferences.get(id);
        if (conference === undefined || conference.pendingReads === 0) return view(id, false);
        conference.pendingReads -= 1;
        return view(id, true);
      }),
    insert: (id, body, signal) =>
      run("insert", signal, () => {
        if (!GOOGLE_EVENT_ID.test(id)) return badRequest("invalid");
        if (!(events.has(id) || deleted.has(id))) return write(id, body);
        return refusal(ERROR_IDS.SCHED_EVENT_EXISTS, 409, "duplicate");
      }),
    patch: (id, body, signal) =>
      run("patch", signal, () => {
        const held = events.get(id);
        if (held === undefined) return gone(id);
        const { attendeeEmail, attendeeName } = held;
        return write(id, { ...body, attendeeEmail, attendeeName });
      }),
    remove: (id, signal) =>
      run("remove", signal, () => {
        if (!events.has(id)) return gone(id);
        removeSending(id);
        return ok(undefined);
      }),
  };

  return {
    ...client,
    events,
    busy,
    calls,
    sends,
    failNext(method: string, error: AppError): void {
      failures.set(method, error);
    },
    markDeleted: drop,
    pendConference(reads: number): void {
      pendingReads = reads;
    },
    refuseConference(how: "status" | "error"): void {
      refusing = how;
    },
  };
}
