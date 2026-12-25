import { db } from "@/db/client";
import { readJsonBody } from "@/features/api/request";
import { afterBooked } from "@/features/scheduling/afterCommit";
import { book } from "@/features/scheduling/book";
import {
  answerPublic,
  bookingAnswer,
  publicDeps,
  type TokenContext,
} from "@/features/scheduling/publicHttp";

export const runtime = "nodejs";

export async function POST(request: Request, context: TokenContext): Promise<Response> {
  const about = { route: "book", kind: "write", request, context } as const;
  return answerPublic(about, async (token, signal) => {
    const body = await readJsonBody(request, signal);
    if (!body.ok) return body;
    const made = await book(db, publicDeps(), token, body.value, signal);
    if (!made.ok) return made;
    const answer = bookingAnswer(made.value);
    await afterBooked(db, made.value);
    return answer;
  });
}
