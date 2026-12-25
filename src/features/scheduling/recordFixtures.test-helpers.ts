import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { deals, organizations, persons } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { hydrateActor } from "@/server/hydrateActor";
import { seedHost } from "./bookingFixtures.test-helpers";
import { signal } from "./linkFixtures.test-helpers";

export async function recordFixtures(db: Db) {
  const stranger = (await seedUser(db)).id;
  const pipe = await seedPipelineWithStages(db, ["New"]);
  const hidden = { ownerId: stranger, visibilityLevel: "owner" as const };

  async function hostActor() {
    const user = await seedHost(db);
    const actor = await hydrateActor(db, user.id, signal);
    if (actor === null) throw new AppError(ERROR_IDS.USER_NOT_FOUND, "host not loaded");
    return actor;
  }

  async function person(patch: Partial<typeof persons.$inferInsert> & { ownerId: string }) {
    const [row] = await db
      .insert(persons)
      .values({ name: "P", visibilityLevel: "all", ...patch })
      .returning();
    return row?.id ?? "";
  }

  const withEmail = (value: string, ownerId: string, patch = {}) =>
    person({ ownerId, emails: [{ label: "work", value, primary: true }], ...patch });

  async function org(ownerId: string, patch = {}) {
    const [row] = await db
      .insert(organizations)
      .values({ name: "O", ownerId, visibilityLevel: "all", ...patch })
      .returning();
    return row?.id ?? "";
  }

  async function deal(ownerId: string, patch: Partial<typeof deals.$inferInsert> = {}) {
    const [row] = await db
      .insert(deals)
      .values({
        title: "D",
        pipelineId: pipe.pipeline.id,
        stageId: pipe.stages[0]?.id ?? "",
        ownerId,
        visibilityLevel: "all",
        ...patch,
      })
      .returning();
    return row?.id ?? "";
  }

  return { stranger, hidden, hostActor, person, withEmail, org, deal };
}
