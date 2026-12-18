import { expect, it } from "vitest";
import { settings } from "@/db/schema/system";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { withLoggedTestDb } from "@/db/testing/queryLog";
import { createOrg } from "@/features/contacts/orgsRepo";
import { type ContactActor, createPerson } from "@/features/contacts/personsRepo";
import { createDeal } from "@/features/deals/dealActions";
import { createLead } from "@/features/leads/leadActions";
import type { EntityCreateSession } from "@/features/permissions/entityCreate";

const LABEL_JOIN_TABLES = ["person_labels", "org_labels", "deal_labels", "lead_labels"];

const touchesLabelJoins = (queries: string[]): string[] =>
  queries.filter((q) => LABEL_JOIN_TABLES.some((t) => q.includes(`"${t}"`)));

it("creates a person, organization, deal and lead without labels without touching the label joins", async () => {
  await withLoggedTestDb(async (db, _params, queries) => {
    const signal = new AbortController().signal;
    await db.insert(settings).values({
      id: true,
      baseCurrency: "USD",
      defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
    });
    const me = await seedUser(db);
    const pipe = await seedPipelineWithStages(db, ["Lead"]);
    const stage = pipe.stages[0];
    expect(stage).toBeDefined();
    const actor: ContactActor = {
      id: me.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(["contact.create"]),
      primaryVisibilityGroupId: null,
    };
    const session: EntityCreateSession = {
      userId: me.id,
      isAdmin: true,
      isActive: true,
      sessionLive: true,
      visibilityGroupIds: [],
      managedUserIds: [],
      primaryVisibilityGroupId: null,
      flags: { "deal.create": true },
    };
    queries.length = 0;

    const person = await createPerson(
      db,
      actor,
      { name: "Jane", emails: [], phones: [], orgId: null, customFields: {} },
      signal,
    );
    const org = await createOrg(
      db,
      actor,
      { name: "Acme", address: null, customFields: {} },
      signal,
    );
    const deal = await createDeal(
      db,
      session,
      { title: "A deal", pipelineId: pipe.pipeline.id, stageId: stage?.id },
      signal,
    );
    const lead = await createLead(db, session, { title: "A lead" }, signal);

    expect([person.ok, org.ok, deal.ok, lead.ok]).toEqual([true, true, true, true]);
    expect(touchesLabelJoins(queries)).toEqual([]);
  });
});
