import { db } from "@/db/client";
import { readJsonBody } from "@/features/api/request";
import { sendEmailCode } from "@/features/scheduling/emailCode";
import { answerPublic, publicDeps, type TokenContext } from "@/features/scheduling/publicHttp";

export const runtime = "nodejs";

export async function POST(request: Request, context: TokenContext): Promise<Response> {
  const about = { route: "code", kind: "code", request, context } as const;
  return answerPublic(about, async (token, signal) => {
    const body = await readJsonBody(request, signal);
    if (!body.ok) return body;
    return sendEmailCode(db, publicDeps(), token, body.value, signal);
  });
}
