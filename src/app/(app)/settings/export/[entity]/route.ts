import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { EXPORT_ENTITIES } from "@/constants/exportEntities";
import { db } from "@/db/client";
import { exportCsvStream } from "@/features/export/exportCsv";
import { recordAudit } from "@/features/identity/audit";
import { can } from "@/features/permissions/can";
import { createContext } from "@/server/trpc/context";

const routeParams = z.object({ entity: z.enum(EXPORT_ENTITIES) });

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ entity: string }> },
): Promise<Response> {
  const { actor } = await createContext();
  if (actor === null) return new NextResponse("Unauthorized", { status: 401 });
  if (!can(actor, "data.export")) return new NextResponse("Forbidden", { status: 403 });

  const parsed = routeParams.safeParse(await params);
  if (!parsed.success) return new NextResponse("Not found", { status: 404 });
  const { entity } = parsed.data;

  try {
    const body = await exportCsvStream(db, actor, entity, req.signal);
    await recordAudit(
      db,
      {
        actorId: actor.id,
        targetType: "settings",
        targetId: null,
        action: "data.exported",
        after: { entity },
      },
      req.signal,
    );
    return new NextResponse(body, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${entity}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch {
    return new NextResponse("Export failed", { status: 500 });
  }
}
