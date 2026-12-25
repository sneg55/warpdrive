import { db } from "@/db/client";
import { offeredSlots } from "@/features/scheduling/offered";
import {
  answerPublic,
  parseSlotRange,
  publicDeps,
  slotsAnswer,
  type TokenContext,
} from "@/features/scheduling/publicHttp";
import { loadPublicLink } from "@/features/scheduling/publicLink";

export const runtime = "nodejs";

export async function GET(request: Request, context: TokenContext): Promise<Response> {
  const about = { route: "slots", kind: "slots", request, context } as const;
  return answerPublic(about, async (token, signal) => {
    const range = parseSlotRange(request);
    if (!range.ok) return range;
    const found = await loadPublicLink(db, token, signal);
    if (!found.ok) return found;
    const { link, host } = found.value;
    const wanted = {
      link,
      hostId: host.id,
      range: range.value,
      durationMinutes: link.durationMinutes,
      own: null,
      fresh: false,
    };
    return slotsAnswer(await offeredSlots(db, publicDeps(), wanted, signal));
  });
}
