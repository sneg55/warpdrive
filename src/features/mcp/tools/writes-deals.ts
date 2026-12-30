import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Db } from "@/db/client";
import { changeOwner } from "@/features/deal-workspace/changeOwner";
import { convertDealToLead, convertDealToLeadInput } from "@/features/deal-workspace/convertToLead";
import {
  createDealWithVisibilityFromParsed,
  isDealVisibleToSession,
} from "@/features/deals/createdVisibility";
import { moveDeal, updateDeal } from "@/features/deals/dealActions";
import {
  changeOwnerInput,
  dealCreateInput,
  dealMoveInput,
  dealUpdateInput,
} from "@/features/deals/schemas";
import {
  createLeadWithVisibilityFromParsed,
  isLeadVisibleToSession,
} from "@/features/leads/createdVisibility";
import { archiveLead } from "@/features/leads/leadActions";
import { convertLead } from "@/features/leads/leadConvert";
import { updateLead } from "@/features/leads/leadUpdate";
import {
  convertLeadInput,
  leadArchiveInput,
  leadCreateInput,
  leadUpdateInput,
} from "@/features/leads/schemas";
import { buildEntityCreateSession, toPermSetUser } from "@/server/actorContext";
import { ok } from "@/types/result";
import {
  type GetCtx,
  getToolActor,
  registerTool,
  resultToTool,
  type ToolRegistry,
  toolError,
  toolResult,
} from "./types";

const convertDealToLeadMcpInput = convertDealToLeadInput.extend({
  ownerId: z.string().uuid().optional(),
});

export function registerDealWriteTools(
  server: McpServer,
  registry: ToolRegistry,
  getCtx: GetCtx,
  db: Db,
): void {
  registerTool(server, registry, {
    name: "create_deal",
    description: "Create a deal",
    inputSchema: dealCreateInput,
    run: async (input, signal) => {
      const actor = getToolActor(getCtx);
      if (!actor.ok) return toolError(actor.error);
      const session = await buildEntityCreateSession(db, actor.value, signal);
      const created = await createDealWithVisibilityFromParsed(db, session, input, signal);
      if (!created.ok) return resultToTool(created);
      if (created.value.visible !== true) return toolResult({ created: true });
      return toolResult(created.value.deal);
    },
  });
  registerTool(server, registry, {
    name: "update_deal",
    description:
      "Update a deal. To mark it lost, set status to lost and pick a preset lost reason with lostReasonId or lostReasonName (the exact name). get_deal returns the active reasons, in order, as lostReasonOptions, and lostReasonRequired says whether this workspace rejects a lost deal without one. lostReason is a free-text comment kept alongside the preset reason.",
    inputSchema: dealUpdateInput,
    run: async (input, signal) => {
      const actor = getToolActor(getCtx);
      if (!actor.ok) return toolError(actor.error);
      return resultToTool(await updateDeal(db, toPermSetUser(actor.value), input, signal));
    },
  });
  registerTool(server, registry, {
    name: "change_deal_owner",
    description: "Reassign a deal to another user",
    inputSchema: changeOwnerInput,
    run: async (input, signal) => {
      const actor = getToolActor(getCtx);
      if (!actor.ok) return toolError(actor.error);
      const session = await buildEntityCreateSession(db, actor.value, signal);
      const outcome = await db.transaction(async (tx) => {
        const changed = await changeOwner(tx, toPermSetUser(actor.value), input, signal);
        if (!changed.ok) return changed;
        const visible = await isDealVisibleToSession(tx, session, changed.value.id, signal);
        return ok(visible ? changed.value : { ownerChanged: true });
      });
      return resultToTool(outcome);
    },
  });
  registerTool(server, registry, {
    name: "move_deal_stage",
    description:
      "Move a deal to another stage of its pipeline. To move it to another pipeline, also set toPipelineId to the pipeline that toStageId belongs to. Without toPipelineId, a stage of another pipeline is refused.",
    inputSchema: dealMoveInput,
    run: async (input, signal) => {
      const actor = getToolActor(getCtx);
      if (!actor.ok) return toolError(actor.error);
      return resultToTool(await moveDeal(db, toPermSetUser(actor.value), input, signal));
    },
  });
  registerTool(server, registry, {
    name: "convert_deal_to_lead",
    description:
      "Turn a deal back into a Leads-Inbox lead: creates a lead carrying the deal's fields, then archives the deal. The lead keeps the deal's owner unless ownerId is given. Returns the new leadId when you can see the lead.",
    inputSchema: convertDealToLeadMcpInput,
    run: async ({ ownerId, ...input }, signal) => {
      const actor = getToolActor(getCtx);
      if (!actor.ok) return toolError(actor.error);
      const session = await buildEntityCreateSession(db, actor.value, signal);
      const user = toPermSetUser(actor.value);
      const outcome = await db.transaction(async (tx) => {
        const converted = await convertDealToLead(tx, user, input, signal, ownerId);
        if (!converted.ok) return converted;
        const visible = await isLeadVisibleToSession(tx, session, converted.value.leadId, signal);
        return ok(visible ? converted.value : { converted: true });
      });
      return resultToTool(outcome);
    },
  });
  registerTool(server, registry, {
    name: "create_lead",
    description: "Create a lead",
    inputSchema: leadCreateInput,
    run: async (input, signal) => {
      const actor = getToolActor(getCtx);
      if (!actor.ok) return toolError(actor.error);
      const session = await buildEntityCreateSession(db, actor.value, signal);
      const created = await createLeadWithVisibilityFromParsed(db, session, input, signal);
      if (!created.ok) return resultToTool(created);
      if (created.value.visible !== true) return toolResult({ created: true });
      return toolResult(created.value.lead);
    },
  });
  registerTool(server, registry, {
    name: "update_lead",
    description: "Update a lead",
    inputSchema: leadUpdateInput,
    run: async (input, signal) => {
      const actor = getToolActor(getCtx);
      if (!actor.ok) return toolError(actor.error);
      const session = await buildEntityCreateSession(db, actor.value, signal);
      return resultToTool(await updateLead(db, session, input, signal));
    },
  });
  registerTool(server, registry, {
    name: "convert_lead_to_deal",
    description: "Convert a lead to a deal",
    inputSchema: convertLeadInput,
    run: async (input, signal) => {
      const actor = getToolActor(getCtx);
      if (!actor.ok) return toolError(actor.error);
      const session = await buildEntityCreateSession(db, actor.value, signal);
      return resultToTool(await convertLead(db, session, input, signal));
    },
  });
  registerTool(server, registry, {
    name: "archive_lead",
    description:
      "Archive a lead out of the inbox, or restore it with archived=false. Use this to retire a lead whose deal already exists, instead of convert_lead_to_deal.",
    inputSchema: leadArchiveInput,
    run: async (input, signal) => {
      const actor = getToolActor(getCtx);
      if (!actor.ok) return toolError(actor.error);
      const session = await buildEntityCreateSession(db, actor.value, signal);
      return resultToTool(await archiveLead(db, session, input, signal));
    },
  });
}
