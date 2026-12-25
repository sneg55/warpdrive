import { db } from "@/db/client";
import { managedSlots } from "@/features/scheduling/managedSlots";
import {
  answerPublic,
  parseSlotRange,
  publicDeps,
  slotsAnswer,
  type TokenContext,
} from "@/features/scheduling/publicHttp";

export const runtime = "nodejs";

export async function GET(request: Request, context: TokenContext): Promise<Response> {
  const about = { route: "manage/slots", kind: "slots", request, context } as const;
  return answerPublic(about, async (manageToken, signal) => {
    const range = parseSlotRange(request);
    if (!range.ok) return range;
    const wanted = { manageToken, range: range.value };
    return slotsAnswer(await managedSlots(db, publicDeps(), wanted, signal));
  });
}
