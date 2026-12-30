import { eq, inArray, sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { pipelines, visibilityGroups } from "@/db/schema";
import { deals } from "@/db/schema/deals";
import { seedPipelineWithStages } from "@/db/testing/factories";
import { authed, h, nextMessage, otherUserId, userId } from "./testHarness.test";

async function publishDealMoved(channel: string, dealId: string): Promise<void> {
  const event = {
    v: 1,
    channel,
    ts: new Date().toISOString(),
    actorId: null,
    type: "deal_moved",
    data: { dealId, toStageId: "s" },
  };
  await h.db.execute(sql`SELECT pg_notify(${channel}, ${JSON.stringify(event)})`);
}

async function seedPipe(): Promise<{ pipelineId: string; stageId: string }> {
  const p = await seedPipelineWithStages(h.db, ["S1"]);
  const stage = p.stages[0];
  if (stage === undefined) throw new Error("seed: no stage");
  return { pipelineId: p.pipeline.id, stageId: stage.id };
}

async function seedDeal(
  pipelineId: string,
  stageId: string,
  ownerId: string,
  boardPosition: string,
): Promise<string> {
  const [row] = await h.db
    .insert(deals)
    .values({
      title: "d",
      status: "open",
      pipelineId,
      stageId,
      boardPosition,
      ownerId,
      visibilityLevel: "owner",
    })
    .returning();
  if (row === undefined) throw new Error("seed: deal insert failed");
  return row.id;
}

describe("ws per-recipient fan-out", () => {
  test("drops a deal_moved event for a deal the subscriber cannot see", async () => {
    const { pipelineId, stageId } = await seedPipe();
    const hiddenDealId = await seedDeal(pipelineId, stageId, otherUserId, "1000");

    const ws = await authed();
    ws.send(JSON.stringify({ kind: "subscribe", channel: `pipeline:${pipelineId}` }));
    await nextMessage(ws, "subscribed");

    let delivered = false;
    ws.on("message", (raw: Buffer) => {
      const msg = JSON.parse(raw.toString()) as { kind?: string };
      if (msg.kind === "event") delivered = true;
    });
    await publishDealMoved(`pipeline:${pipelineId}`, hiddenDealId);
    await new Promise((r) => setTimeout(r, 400));
    expect(delivered).toBe(false);
  });

  test("delivers a deal_moved event for a deal the subscriber can see (seq 0)", async () => {
    const { pipelineId, stageId } = await seedPipe();
    const visibleDealId = await seedDeal(pipelineId, stageId, userId, "1000");

    const ws = await authed();
    ws.send(JSON.stringify({ kind: "subscribe", channel: `pipeline:${pipelineId}` }));
    await nextMessage(ws, "subscribed");

    const eventP = nextMessage(ws, "event");
    await publishDealMoved(`pipeline:${pipelineId}`, visibleDealId);
    const evt = await eventP;
    const inner = evt.event as { seq: number; data: { dealId: string } };
    expect(inner.data.dealId).toBe(visibleDealId);
    expect(inner.seq).toBe(0);
  });

  test("tells a subscriber about a deleted deal they could see, and stays silent about one they could not", async () => {
    const { pipelineId, stageId } = await seedPipe();
    const hiddenDealId = await seedDeal(pipelineId, stageId, otherUserId, "1000");
    const visibleDealId = await seedDeal(pipelineId, stageId, userId, "2000");
    await h.db.update(deals).set({ deletedAt: new Date() });

    const ws = await authed();
    ws.send(JSON.stringify({ kind: "subscribe", channel: `pipeline:${pipelineId}` }));
    await nextMessage(ws, "subscribed");

    const eventP = nextMessage(ws, "event");
    await publishDealMoved(`pipeline:${pipelineId}`, hiddenDealId);
    await publishDealMoved(`pipeline:${pipelineId}`, visibleDealId);
    const inner = (await eventP).event as { seq: number; data: { dealId: string } };
    expect(inner.data.dealId).toBe(visibleDealId);
    expect(inner.seq).toBe(0);
  });

  test("tells the old board about a deal that left for a pipeline the subscriber cannot see", async () => {
    const { pipelineId, stageId } = await seedPipe();
    const dealId = await seedDeal(pipelineId, stageId, userId, "1000");
    const hiddenDealId = await seedDeal(pipelineId, stageId, otherUserId, "2000");
    const target = await seedPipe();
    const [group] = await h.db
      .insert(visibilityGroups)
      .values({ name: `Hidden ${target.pipelineId}` })
      .returning();
    await h.db
      .update(pipelines)
      .set({ visibilityGroupId: group?.id })
      .where(eq(pipelines.id, target.pipelineId));

    const ws = await authed();
    ws.send(JSON.stringify({ kind: "subscribe", channel: `pipeline:${pipelineId}` }));
    await nextMessage(ws, "subscribed");
    await h.db
      .update(deals)
      .set({ pipelineId: target.pipelineId, stageId: target.stageId })
      .where(inArray(deals.id, [dealId, hiddenDealId]));

    const eventP = nextMessage(ws, "event");
    await publishDealMoved(`pipeline:${pipelineId}`, hiddenDealId);
    await publishDealMoved(`pipeline:${pipelineId}`, dealId);
    const inner = (await eventP).event as { seq: number; data: { dealId: string } };
    expect(inner.data.dealId).toBe(dealId);
    expect(inner.seq).toBe(0);
  });

  test("does not let anyone open a deleted deal's own channel", async () => {
    const { pipelineId, stageId } = await seedPipe();
    const dealId = await seedDeal(pipelineId, stageId, userId, "1000");
    await h.db.update(deals).set({ deletedAt: new Date() });

    const ws = await authed();
    ws.send(JSON.stringify({ kind: "subscribe", channel: `deal:${dealId}` }));
    expect(await nextMessage(ws, "error")).toMatchObject({ channel: `deal:${dealId}` });
  });

  test("a dropped (invisible) event does NOT advance the per-socket seq", async () => {
    const { pipelineId, stageId } = await seedPipe();
    const hiddenDealId = await seedDeal(pipelineId, stageId, otherUserId, "1000");
    const visibleDealId = await seedDeal(pipelineId, stageId, userId, "2000");

    const ws = await authed();
    ws.send(JSON.stringify({ kind: "subscribe", channel: `pipeline:${pipelineId}` }));
    await nextMessage(ws, "subscribed");

    const eventP = nextMessage(ws, "event");
    await publishDealMoved(`pipeline:${pipelineId}`, hiddenDealId);
    await new Promise((r) => setTimeout(r, 150));
    await publishDealMoved(`pipeline:${pipelineId}`, visibleDealId);
    const evt = await eventP;
    const inner = evt.event as { seq: number; data: { dealId: string } };
    expect(inner.data.dealId).toBe(visibleDealId);
    expect(inner.seq).toBe(0);
  });
});
