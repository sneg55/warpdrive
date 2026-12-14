import { z } from "zod";
import { parseRetryAfter, readJson } from "./provider/agenticHttp";

const googleErrorBodySchema = z.object({
  error: z.object({
    status: z.string().optional(),
    errors: z.array(z.object({ reason: z.string().optional() })).optional(),
  }),
});

export interface GmailFailureContext {
  status: number;
  statusText: string;
  reason: string | null;
  retryAfterSeconds: number | null;
}

export async function gmailFailureContext(res: Response): Promise<GmailFailureContext> {
  const retryAfterSeconds = parseRetryAfter(res);
  const parsed = googleErrorBodySchema.safeParse(await readJson(res));
  const reason = parsed.success
    ? (parsed.data.error.errors?.[0]?.reason ?? parsed.data.error.status ?? null)
    : null;
  return { status: res.status, statusText: res.statusText, reason, retryAfterSeconds };
}
