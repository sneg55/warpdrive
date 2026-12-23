import { and, desc, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { Person } from "@/db/schema";
import { persons, users } from "@/db/schema";
import { addedAddresses, linkOlderThreadsToPerson } from "@/features/email/linkOlderThreads";
import { enqueueDealSearchRefreshForPersons } from "@/features/intercom/dealSearch/enqueue";
import {
  syncCreatedEntityLabelNames,
  syncEntityLabelNames,
} from "@/features/labels/labelsRepo.entities";
import { can } from "@/features/permissions/can";
import { canSee } from "@/features/permissions/canSee";
import { permDenied } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import { assertReferenceVisible } from "@/features/permissions/referenceCheck";
import type { VisiblePersonOrOrg } from "@/features/permissions/types";
import { isUuidParam } from "@/lib/isUuidParam";
import { err, ok, type Result } from "@/types/result";
import type { DealVisibilitySession } from "@/types/session";
import {
  type CustomFieldsUpdateMode,
  resolveContactCustomFields,
  validateContactCustomFields,
} from "./customFieldsValidation";
import { resolvePersonName, splitName } from "./personName";
import { derivePrimaryEmail } from "./primaryEmail";
import { resolveOwnerUpdate } from "./resolveOwnerUpdate";
import type { PersonCreateInput, PersonUpdateInput } from "./schemas";
import { deriveContactVisibility } from "./visibility";

export interface ContactActor extends PermSetUser {
  primaryVisibilityGroupId: string | null;
}

function toRefActor(actor: ContactActor): DealVisibilitySession {
  return {
    userId: actor.id,
    isActive: actor.isActive,
    sessionLive: true,
    isAdmin: actor.type === "admin",
    visibilityGroupIds: Array.from(actor.groupIds),
    managedUserIds: Array.from(actor.managedUserIds ?? []),
  };
}

export function toVisibleRecord(row: Person): VisiblePersonOrOrg {
  return {
    kind: "person",
    ownerId: row.ownerId,
    visibilityLevel: row.visibilityLevel,
    visibilityGroupId: row.visibilityGroupId,
    visibleToUserIds: row.visibleToUserIds,
  };
}

export async function createPerson(
  db: Db,
  actor: ContactActor,
  input: PersonCreateInput,
  signal: AbortSignal,
): Promise<Result<Person, AppError>> {
  signal.throwIfAborted();

  if (!can(actor, "contact.create")) {
    return err(permDenied(actor, "contact.create"));
  }

  const cfResult = await validateContactCustomFields(db, "person", input.customFields, signal, {
    requireImportant: true,
  });
  if (cfResult.ok === false) return cfResult;

  const visResult = await deriveContactVisibility(db, actor, "person", signal);
  if (visResult.ok === false) return visResult;

  const { level, visibilityGroupId } = visResult.value;
  signal.throwIfAborted();

  return db.transaction(async (tx) => {
    signal.throwIfAborted();

    if (input.orgId !== null) {
      const ref = await assertReferenceVisible(
        tx,
        toRefActor(actor),
        { kind: "organization", id: input.orgId },
        signal,
      );
      if (ref.ok === false) return ref;
    }

    const derivedName = splitName(input.name);

    const [row] = await tx
      .insert(persons)
      .values({
        name: input.name,
        firstName: input.firstName ?? derivedName.firstName,
        lastName: input.lastName ?? derivedName.lastName,
        primaryEmail: derivePrimaryEmail(input.emails),
        emails: input.emails,
        phones: input.phones,
        orgId: input.orgId,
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
    await syncCreatedEntityLabelNames(tx, "person", row.id, row.labels, signal);
    const addresses = row.emails.map((e) => e.value);
    await linkOlderThreadsToPerson(
      tx,
      { personId: row.id, person: toVisibleRecord(row), addresses },
      signal,
    );
    return ok(row);
  });
}

async function afterEmailEdit(
  tx: Db,
  input: PersonUpdateInput,
  before: Person,
  after: Person,
  signal: AbortSignal,
): Promise<void> {
  if (input.emails === undefined) return;
  await enqueueDealSearchRefreshForPersons(tx, [after.id], signal);
  const addresses = addedAddresses(before.emails, after.emails);
  await linkOlderThreadsToPerson(
    tx,
    { personId: after.id, person: toVisibleRecord(after), addresses },
    signal,
  );
}

export type PersonEditAuthority = "requires-contact-edit" | "actor-just-created-this-person";

export async function updatePerson(
  db: Db,
  actor: ContactActor,
  input: PersonUpdateInput,
  signal: AbortSignal,
  authority: PersonEditAuthority = "requires-contact-edit",
  mode: { customFields?: CustomFieldsUpdateMode } = {},
): Promise<Result<Person, AppError>> {
  signal.throwIfAborted();

  return db.transaction(async (tx) => {
    signal.throwIfAborted();

    const [current] = await tx
      .select()
      .from(persons)
      .where(and(eq(persons.id, input.id), isNull(persons.deletedAt)))
      .for("no key update");

    if (current === undefined || canSee(actor, toVisibleRecord(current)) === false) {
      return err(new AppError(ERROR_IDS.CONTACT_NOT_FOUND, "not found", { id: input.id }));
    }
    if (
      authority === "requires-contact-edit" &&
      !can(actor, "contact.edit", toVisibleRecord(current))
    ) {
      return err(permDenied(actor, "contact.edit", toVisibleRecord(current), { id: input.id }));
    }

    const resolvedEmails = (input.emails ?? current.emails).map((e) => ({
      ...e,
      primary: e.primary === true,
    }));

    const customFields = await resolveContactCustomFields(
      tx,
      "person",
      current.customFields as Record<string, unknown>,
      input.customFields,
      mode.customFields ?? "replace",
      signal,
    );
    if (customFields.ok === false) return customFields;

    const resolvedOrgId = input.orgId === undefined ? current.orgId : input.orgId;

    if (resolvedOrgId !== null && resolvedOrgId !== current.orgId) {
      const ref = await assertReferenceVisible(
        tx,
        toRefActor(actor),
        { kind: "organization", id: resolvedOrgId },
        signal,
      );
      if (ref.ok === false) return ref;
    }

    const ownerResult = await resolveOwnerUpdate(tx, actor, input.ownerId, current.ownerId, signal);
    if (ownerResult.ok === false) return ownerResult;

    const resolvedName = resolvePersonName(input, current);

    const [row] = await tx
      .update(persons)
      .set({
        name: resolvedName.name === "" ? current.name : resolvedName.name,
        firstName: resolvedName.firstName,
        lastName: resolvedName.lastName,
        emails: resolvedEmails,
        phones: input.phones ?? current.phones,
        orgId: resolvedOrgId,
        ownerId: ownerResult.value,
        primaryEmail: derivePrimaryEmail(resolvedEmails),
        customFields: customFields.value,
        labels: input.labels ?? current.labels,
      })
      .where(and(eq(persons.id, input.id), isNull(persons.deletedAt)))
      .returning();

    if (row === undefined) {
      return err(new AppError(ERROR_IDS.DB_INSERT_FAILED, "update returned no rows", {}));
    }
    if (input.labels !== undefined) {
      await syncEntityLabelNames(tx, "person", row.id, row.labels, signal);
    }
    await afterEmailEdit(tx, input, current, row, signal);
    return ok(row);
  });
}

export async function findPersonsByEmail(
  db: Db,
  actor: ContactActor,
  email: string,
  signal: AbortSignal,
): Promise<Person[]> {
  signal.throwIfAborted();
  const rows = await db
    .select()
    .from(persons)
    .where(
      and(
        isNull(persons.deletedAt),
        sql`person_email_addresses(${persons.emails}) @> ARRAY[lower(btrim(${email}))]`,
      ),
    )
    .orderBy(desc(persons.createdAt));
  signal.throwIfAborted();
  return rows.filter((row) => canSee(actor, toVisibleRecord(row)) === true);
}

export type PersonDetail = Person & { ownerName: string | null };

export async function getPerson(
  db: Db,
  actor: ContactActor,
  id: string,
  signal: AbortSignal,
): Promise<Result<PersonDetail, AppError>> {
  signal.throwIfAborted();

  if (!isUuidParam(id)) {
    return err(new AppError(ERROR_IDS.CONTACT_NOT_FOUND, "not found", { id }));
  }

  const [row] = await db
    .select({ ...getTableColumns(persons), ownerName: users.name })
    .from(persons)
    .leftJoin(users, eq(users.id, persons.ownerId))
    .where(and(eq(persons.id, id), isNull(persons.deletedAt)));

  if (row === undefined || canSee(actor, toVisibleRecord(row)) === false) {
    return err(new AppError(ERROR_IDS.CONTACT_NOT_FOUND, "not found", { id }));
  }
  return ok(row);
}
