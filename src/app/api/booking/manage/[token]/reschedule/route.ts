import { db } from "@/db/client";
import { readJsonBody } from "@/features/api/request";
import { afterRescheduled } from "@/features/scheduling/afterCommit";
import {
  answerPublic,
  bookingAnswer,
  parseRescheduleBody,
  publicDeps,
  type TokenContext,
} from "@/features/scheduling/publicHttp";
import { rescheduleBooking } from "@/features/scheduling/reschedule";

export const runtime = "nodejs";

export async function POST(request: Request, context: TokenContext): Promise<Response> {
  const about = { route: "manage/reschedule", kind: "write", request, context } as const;
  return answerPublic(about, async (manageToken, signal) => {
    const body = await readJsonBody(request, signal);
    if (!body.ok) return body;
    const wanted = parseRescheduleBody(body.value);
    if (!wanted.ok) return wanted;
    const asked = { manageToken, start: wanted.value.start };
    const moved = await rescheduleBooking(db, publicDeps(), asked, signal);
    if (!moved.ok) return moved;
    const { after, ...rest } = moved.value;
    const answer = bookingAnswer({ ...rest, activity: after });
    await afterRescheduled(db, moved.value);
    return answer;
  });
}
