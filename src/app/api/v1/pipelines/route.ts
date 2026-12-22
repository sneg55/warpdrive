import { db } from "@/db/client";
import { getPipelines } from "@/features/api/pipelinesApi";

export const runtime = "nodejs";

const REQUEST_TIMEOUT_MS = 10_000;

function routeSignal(request: Request): AbortSignal {
  return AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
}

export async function GET(request: Request): Promise<Response> {
  return getPipelines(db, request, routeSignal(request));
}
