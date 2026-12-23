import { and, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { Organization } from "@/db/schema";
import { organizations, users } from "@/db/schema";
import {
  syncCreatedEntityLabelNames,
  syncEntityLabelNames,
} from "@/features/labels/labelsRepo.entities";
import { can } from "@/features/permissions/can";
import { canSee } from "@/features/permissions/canSee";
import { permDenied } from "@/features/permissions/denial";
import type { VisiblePersonOrOrg } from "@/features/permissions/types";
import { isUuidParam } from "@/lib/isUuidParam";
import { err, ok, type Result } from "@/types/result";
import {
  type ContactFilterDefinition,
  compileContactFilter,
  ORG_COLUMN_SQL,
  ORG_FILTER_CONFIG,
} from "./contactFilter";
import { validateContactCustomFields } from "./customFieldsValidation";
import { orgCounts } from "./orgCounts";
import { orgOrderBy } from "./orgSort";
import type { ContactActor } from "./personsRepo";
import { resolveOwnerUpdate } from "./resolveOwnerUpdate";
import type { OrgCreateInput, OrgSortField, OrgUpdateInput } from "./schemas";
import { deriveContactVisibility } from "./visibility";

type AddressInput = {
  houseNumber?: string;
  street?: string;
  city?: string;
  region?: string;
  postal?: string;
  country?: string;
  lat?: number;
  lng?: number;
};

export function toVisibleRecord(row: Organization): VisiblePersonOrOrg {
  return {
    kind: "organization",
    ownerId: row.ownerId,
    visibilityLevel: row.visibilityLevel,
    visibilityGroupId: row.visibilityGroupId,
    visibleToUserIds: row.visibleToUserIds,
  };
}

export function addressIsValid(a: AddressInput): boolean {
  const hasLat = a.lat != null;
  const hasLng = a.lng != null;
  return hasLat === hasLng;
}

function rejectInvalidAddress(address: AddressInput | null | undefined): AppError | null {
  if (address === undefined || address === null) return null;
  if (addressIsValid(address)) return null;
  return new AppError(ERROR_IDS.CONTACT_ADDRESS_INVALID, "address invalid", {});
}

export async function createOrg(
  db: Db,
  actor: ContactActor,
  input: OrgCreateInput,
  signal: AbortSignal,
): Promise<Result<Organization, AppError>> {
  signal.throwIfAborted();

  if (input.address !== null && addressIsValid(input.address) === false) {
    return err(new AppError(ERROR_IDS.CONTACT_ADDRESS_INVALID, "address invalid", {}));
  }

  const cfResult = await validateContactCustomFields(
    db,
    "organization",
    input.customFields,
    signal,
    { requireImportant: true },
  );
  if (cfResult.ok === false) return cfResult;

  const visResult = await deriveContactVisibility(db, actor, "organization", signal);
  if (visResult.ok === false) return visResult;

  const { level, visibilityGroupId } = visResult.value;
  signal.throwIfAborted();

  return db.transaction(async (tx) => {
    signal.throwIfAborted();

    const [row] = await tx
      .insert(organizations)
      .values({
        name: input.name,
        address: input.address,
        ownerId: actor.id,
        visibilityLevel: level,
        visibilityGroupId,
        customFields: cfResult.value,
        labels: input.labels ?? [],
      })
      .returning();

    if (row === undefined) {
      return err(new AppError(ERROR_IDS.DB_INSERT_FAILED, "insert returned no rows", {}));
    }
    await syncCreatedEntityLabelNames(tx, "organization", row.id, row.labels, signal);
    return ok(row);
  });
}

export async function findOrgsByName(
  db: Db,
  actor: ContactActor,
  query: string,
  page: { start: number; limit: number },
  signal: AbortSignal,
): Promise<Organization[]> {
  signal.throwIfAborted();
  const literal = query.trim();
  const pattern = `%${escapeLikePattern(literal)}%`;
  const prefixPattern = `${escapeLikePattern(literal)}%`;
  const rows = await db
    .select()
    .from(organizations)
    .where(
      and(
        isNull(organizations.deletedAt),
        sql`lower(${organizations.name}) like lower(${pattern})`,
      ),
    )
    .orderBy(
      sql`case
        when lower(${organizations.name}) = lower(${literal}) then 0
        when lower(${organizations.name}) like lower(${prefixPattern}) then 1
        else 2
      end`,
      sql`lower(${organizations.name})`,
      organizations.id,
    );
  signal.throwIfAborted();
  const visible = rows.filter((row) => canSee(actor, toVisibleRecord(row)) === true);
  return visible.slice(page.start, page.start + page.limit);
}

function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function updateOrg(
  db: Db,
  actor: ContactActor,
  input: OrgUpdateInput,
  signal: AbortSignal,
): Promise<Result<Organization, AppError>> {
  signal.throwIfAborted();

  return db.transaction(async (tx) => {
    signal.throwIfAborted();

    const [current] = await tx
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, input.id), isNull(organizations.deletedAt)))
      .for("no key update");

    if (current === undefined || canSee(actor, toVisibleRecord(current)) === false) {
      return err(new AppError(ERROR_IDS.CONTACT_NOT_FOUND, "not found", { id: input.id }));
    }
    if (!can(actor, "contact.edit", toVisibleRecord(current))) {
      return err(permDenied(actor, "contact.edit", toVisibleRecord(current), { id: input.id }));
    }

    const addressError = rejectInvalidAddress(input.address);
    if (addressError !== null) return err(addressError);

    let resolvedCustomFields: Record<string, unknown> = current.customFields as Record<
      string,
      unknown
    >;
    if (input.customFields !== undefined) {
      const cfResult = await validateContactCustomFields(
        tx,
        "organization",
        input.customFields,
        signal,
      );
      if (cfResult.ok === false) return cfResult;
      resolvedCustomFields = cfResult.value;
    }

    const ownerResult = await resolveOwnerUpdate(tx, actor, input.ownerId, current.ownerId, signal);
    if (ownerResult.ok === false) return ownerResult;

    const [row] = await tx
      .update(organizations)
      .set({
        name: input.name ?? current.name,
        ownerId: ownerResult.value,
        address: input.address === undefined ? current.address : input.address,
        customFields: resolvedCustomFields,
        domain: input.domain === undefined ? current.domain : input.domain,
        industry: input.industry === undefined ? current.industry : input.industry,
        employeeCount:
          input.employeeCount === undefined ? current.employeeCount : input.employeeCount,
        annualRevenue:
          input.annualRevenue === undefined ? current.annualRevenue : input.annualRevenue,
        linkedinUrl: input.linkedinUrl === undefined ? current.linkedinUrl : input.linkedinUrl,
        labels: input.labels ?? current.labels,
      })
      .where(and(eq(organizations.id, input.id), isNull(organizations.deletedAt)))
      .returning();

    if (row === undefined) {
      return err(new AppError(ERROR_IDS.DB_INSERT_FAILED, "update returned no rows", {}));
    }
    if (input.labels !== undefined) {
      await syncEntityLabelNames(tx, "organization", row.id, row.labels, signal);
    }
    return ok(row);
  });
}

export type OrgDetail = Organization & { ownerName: string | null };

export async function getOrg(
  db: Db,
  actor: ContactActor,
  id: string,
  signal: AbortSignal,
): Promise<Result<OrgDetail, AppError>> {
  signal.throwIfAborted();

  if (!isUuidParam(id)) {
    return err(new AppError(ERROR_IDS.CONTACT_NOT_FOUND, "not found", { id }));
  }

  const [row] = await db
    .select({ ...getTableColumns(organizations), ownerName: users.name })
    .from(organizations)
    .leftJoin(users, eq(users.id, organizations.ownerId))
    .where(and(eq(organizations.id, id), isNull(organizations.deletedAt)));

  if (row === undefined || canSee(actor, toVisibleRecord(row)) === false) {
    return err(new AppError(ERROR_IDS.CONTACT_NOT_FOUND, "not found", { id }));
  }
  return ok(row);
}

interface OrgListRow extends Organization {
  customFields: Record<string, unknown>;
  peopleCount: number;
  closedDeals: number;
  openDeals: number;
}

export interface ListOrgsResult {
  rows: OrgListRow[];
  total: number;
}

export async function listOrgs(
  db: Db,
  actor: ContactActor,
  opts: {
    offset: number;
    limit: number;
    sort?: { field: OrgSortField; dir: "asc" | "desc" };
    filter?: ContactFilterDefinition;
  },
  signal: AbortSignal,
): Promise<ListOrgsResult> {
  signal.throwIfAborted();

  const filterSql =
    opts.filter !== undefined
      ? compileContactFilter(opts.filter, ORG_FILTER_CONFIG, ORG_COLUMN_SQL, actor.id)
      : null;
  const whereClause =
    filterSql !== null
      ? and(isNull(organizations.deletedAt), filterSql)
      : isNull(organizations.deletedAt);

  const rows = await db
    .select()
    .from(organizations)
    .where(whereClause)
    .orderBy(await orgOrderBy(db, opts.sort, signal), organizations.id);
  signal.throwIfAborted();

  const visible = rows.filter((row) => canSee(actor, toVisibleRecord(row)));
  const page = visible.slice(opts.offset, opts.offset + opts.limit);

  const { peopleCounts, closedDealCounts, openDealCounts } = await orgCounts(
    db,
    actor,
    page.map((row) => row.id),
    signal,
  );

  return {
    total: visible.length,
    rows: page.map((row) => ({
      ...row,
      customFields: row.customFields as Record<string, unknown>,
      peopleCount: peopleCounts.get(row.id) ?? 0,
      closedDeals: closedDealCounts.get(row.id) ?? 0,
      openDeals: openDealCounts.get(row.id) ?? 0,
    })),
  };
}
