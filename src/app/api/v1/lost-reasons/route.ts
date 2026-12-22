import { db } from "@/db/client";
import { getLostReasons } from "@/features/api/pipelinesApi";

export const runtime = "nodejs";

const REQUEST_TIMEOUT_MS = 10_000;

function routeSignal(request: Request): AbortSignal {
  return AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
}

export async function GET(request: Request): Promise<Response> {
  return getLostReasons(db, request, routeSignal(request));
}
