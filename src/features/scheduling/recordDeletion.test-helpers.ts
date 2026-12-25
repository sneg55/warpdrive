import { eq } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { activities, deals } from "@/db/schema";
import { deleteOrg } from "@/features/contacts/deleteOrg";
import { deletePerson } from "@/features/contacts/deletePerson";
import { deleteDeal as deleteDealFromWorkspace } from "@/features/deal-workspace/deleteDeal";
import { deleteDeal } from "@/features/deals/deleteDeal";
import type { ImportContext } from "@/features/import/externalIds";
import { undoOneRow } from "@/features/import/undoDelete";
import { hydrateActor } from "@/server/hydrateActor";
import { book } from "./book";
import {
  at,
  bookingRequest,
  fakeDeps,
  seedHost,
  seedLink,
  seedShare,
} from "./bookingFixtures.test-helpers";
import { signal } from "./linkFixtures.test-helpers";
import { recordFixtures } from "./recordFixtures.test-helpers";

export const HOST_FLAGS = {
  "activity.create": true,
  "activity.delete_any": true,
  "deal.edit_any": true,
  "deal.delete_any": true,
  "contact.delete_any": true,
};

export async function meetingOnRecords(db: Db, activityTypeId: string) {
  const host = await seedHost(db, HOST_FLAGS);
  const hydrated = await hydrateActor(db, host.id, signal);
  if (hydrated === null) throw new AppError(ERROR_IDS.USER_NOT_FOUND, "host not loaded");
  const actor = { ...hydrated, primaryVisibilityGroupId: null };
  const make = await recordFixtures(db);
  const orgId = await make.org(host.id);
  const personId = await make.withEmail("jane@example.com", host.id, { orgId });
  const dealId = await make.deal(host.id, { orgId });
  const { link } = await seedLink(db, { ownerId: host.id, activityTypeId });
  const share = await seedShare(db, link.id, { dealId });
  const { deps } = fakeDeps();
  const bookAt = async (time: string) => {
    const request = bookingRequest({ start: at(time) });
    const booked = await book(db, deps, share.token, request, signal);
    if (!booked.ok) throw booked.error;
    return booked.value;
  };
  const { booking, activity } = await bookAt("10:00");
  return { host, actor, orgId, personId, dealId, share, deps, booking, activity, bookAt };
}

export type MeetingOnRecords = Awaited<ReturnType<typeof meetingOnRecords>>;

async function dealVersion(db: Db, dealId: string): Promise<string> {
  const [deal] = await db.select().from(deals).where(eq(deals.id, dealId));
  return deal?.updatedAt.toISOString() ?? "";
}

const onlyParent = {
  deal: { personId: null, orgId: null },
  person: { dealId: null, orgId: null },
  organization: { dealId: null, personId: null },
} as const;

export async function keepOnlyParent(db: Db, id: string, kind: keyof typeof onlyParent) {
  await db.update(activities).set(onlyParent[kind]).where(eq(activities.id, id));
}

const IMPORT: ImportContext = {
  source: "csv",
  batchId: "00000000-0000-4000-8000-000000000000",
  createMissingStages: false,
};

export const deletions = {
  "a deal": {
    kind: "deal",
    run: (db: Db, m: MeetingOnRecords) => deleteDeal(db, m.actor, m.dealId, signal),
  },
  "a deal from its page": {
    kind: "deal",
    run: async (db: Db, m: MeetingOnRecords) => {
      const expectedUpdatedAt = await dealVersion(db, m.dealId);
      const input = { dealId: m.dealId, expectedUpdatedAt };
      return deleteDealFromWorkspace(db, m.actor, input, signal);
    },
  },
  "a person": {
    kind: "person",
    run: (db: Db, m: MeetingOnRecords) => deletePerson(db, m.actor, m.personId, signal),
  },
  "an organization": {
    kind: "organization",
    run: (db: Db, m: MeetingOnRecords) => deleteOrg(db, m.actor, m.orgId, signal),
  },
  "an imported deal by undoing the import": {
    kind: "deal",
    run: async (db: Db, m: MeetingOnRecords) => {
      const row = { id: m.dealId, orgId: null, personId: null, noteId: null };
      const side = { attempted: 0, removed: 0 };
      return { ok: await undoOneRow(db, m.actor, "deal", row, side, IMPORT, signal) };
    },
  },
} as const;
