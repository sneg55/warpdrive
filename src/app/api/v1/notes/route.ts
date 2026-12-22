import { db } from "@/db/client";
import { getNotes, postNotes } from "@/features/api/notesApi";

export const runtime = "nodejs";

const REQUEST_TIMEOUT_MS = 10_000;

function routeSignal(request: Request): AbortSignal {
  return AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
}

export async function GET(request: Request): Promise<Response> {
  return getNotes(db, request, routeSignal(request));
}

export async function POST(request: Request): Promise<Response> {
  return postNotes(db, request, routeSignal(request));
}
