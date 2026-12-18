import openapiDocument from "@/features/api/openapi.json";

export const runtime = "nodejs";

export function GET(): Response {
  return Response.json(openapiDocument);
}
