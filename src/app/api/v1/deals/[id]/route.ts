import { db } from "@/db/client";
import { getDeal, patchDeal } from "@/features/api/dealsApi";

export const runtime = "nodejs";

const REQUEST_TIMEOUT_MS = 10_000;

function routeSignal(request: Request): AbortSignal {
  return AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
}

export async function GET(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await ctx.params;
  return getDeal(db, request, routeSignal(request), id);
}

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await ctx.params;
  return patchDeal(db, request, routeSignal(request), id);
}
