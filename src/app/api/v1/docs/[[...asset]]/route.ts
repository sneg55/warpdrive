import { env } from "@/config/env";
import { readSwaggerAsset, swaggerUiHtml } from "@/features/api/swaggerUi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HTML_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
} as const;
const REQUEST_TIMEOUT_MS = 10_000;

interface RouteContext {
  params: Promise<{ asset?: string[] }>;
}

function notFound(): Response {
  return new Response(null, { status: 404 });
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  if (env.NODE_ENV !== "development") return notFound();
  const { asset } = await context.params;
  if (asset === undefined || asset.length === 0) {
    return new Response(swaggerUiHtml(), { status: 200, headers: HTML_HEADERS });
  }
  if (asset.length > 1) return notFound();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
  const response = await readSwaggerAsset(asset[0] ?? "", signal);
  return response ?? notFound();
}
