import { db } from "@/db/client";
import { postLeads } from "@/features/api/leadsApi";

export const runtime = "nodejs";

const REQUEST_TIMEOUT_MS = 10_000;

function routeSignal(request: Request): AbortSignal {
  return AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
}

export async function POST(request: Request): Promise<Response> {
  return postLeads(db, request, routeSignal(request));
}
