import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { EntityType } from "@/types/entityRef";
import { err, ok, type Result } from "@/types/result";

export const apiNoteBody = z.string().min(1).max(50_000);

const apiNoteParents = {
  personId: z.string().uuid().optional(),
  dealId: z.string().uuid().optional(),
  orgId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
} as const;

type ApiNoteParents = {
  [K in keyof typeof apiNoteParents]?: string;
};

const PARENT_KINDS: Array<{ field: keyof ApiNoteParents; entityType: EntityType }> = [
  { field: "personId", entityType: "person" },
  { field: "dealId", entityType: "deal" },
  { field: "orgId", entityType: "organization" },
  { field: "leadId", entityType: "lead" },
];

function parentOf(values: ApiNoteParents): { entityType: EntityType; entityId: string } | null {
  const found = PARENT_KINDS.filter((k) => values[k.field] !== undefined);
  if (found.length !== 1) return null;
  const kind = found[0];
  if (kind === undefined) return null;
  const entityId = values[kind.field];
  if (entityId === undefined) return null;
  return { entityType: kind.entityType, entityId };
}

export const apiNoteCreateInput = z
  .strictObject({ ...apiNoteParents, body: apiNoteBody, pinned: z.boolean().optional() })
  .superRefine((values, ctx) => {
    if (parentOf(values) === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "exactly one of personId, dealId, orgId or leadId is required",
      });
    }
  })
  .transform((values) => {
    const parent = parentOf(values);
    if (parent === null) throw new AppError(ERROR_IDS.NOTE_INPUT_INVALID, "no single parent");
    return {
      entityType: parent.entityType,
      entityId: parent.entityId,
      body: values.body,
      pinned: values.pinned ?? false,
    };
  });

export type ApiNoteCreateInput = z.output<typeof apiNoteCreateInput>;

export const apiNoteUpdateInput = z
  .strictObject({ body: apiNoteBody, pinned: z.boolean().optional() })
  .transform((values) => ({ body: values.body, pinned: values.pinned }));

export type ApiNoteUpdateInput = z.output<typeof apiNoteUpdateInput>;

export interface NoteListQuery {
  entityType: EntityType;
  entityId: string;
  start: number;
  limit: number;
}

const listParentInput = z
  .strictObject(apiNoteParents)
  .superRefine((values, ctx) => {
    if (parentOf(values) === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "exactly one of personId, dealId, orgId or leadId is required",
      });
    }
  })
  .transform((values) => {
    const parent = parentOf(values);
    if (parent === null) throw new AppError(ERROR_IDS.NOTE_INPUT_INVALID, "no single parent");
    return parent;
  });

const listPaginationInput = z.object({
  start: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export function parseNoteListQuery(params: URLSearchParams): Result<NoteListQuery, AppError> {
  const rawParents: Record<string, string | undefined> = {};
  for (const kind of PARENT_KINDS) rawParents[kind.field] = params.get(kind.field) ?? undefined;
  const parents = listParentInput.safeParse(rawParents);
  if (!parents.success) {
    return err(new AppError(ERROR_IDS.API_QUERY_INVALID, "exactly one parent query is required"));
  }
  const pagination = listPaginationInput.safeParse({
    start: params.get("start") ?? undefined,
    limit: params.get("limit") ?? undefined,
  });
  if (!pagination.success) {
    return err(new AppError(ERROR_IDS.API_QUERY_INVALID, "start or limit is invalid"));
  }
  return ok({
    entityType: parents.data.entityType,
    entityId: parents.data.entityId,
    start: pagination.data.start,
    limit: pagination.data.limit,
  });
}
