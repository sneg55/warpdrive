import { db } from "@/db/client";
import { patchOrganization } from "@/features/api/orgsApi";

export const runtime = "nodejs";

const REQUEST_TIMEOUT_MS = 10_000;

function routeSignal(request: Request): AbortSignal {
  return AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
}

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await ctx.params;
  return patchOrganization(db, request, routeSignal(request), id);
}
