"use server";

import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { can } from "@/features/permissions/can";
import { permDenied } from "@/features/permissions/denial";
import { guardWrite } from "@/server/guardWrite";
import { createContext } from "@/server/trpc/context";
import { type ActionResult as ActionResultOf, clientErr } from "@/types/actionResult";
import { loadContactActor, toContactActor } from "./actorAdapters";
import {
  type ContactCustomFieldPatchInput,
  contactCustomFieldPatchInput,
  patchContactCustomField,
} from "./contactCustomFieldPatch";
import { deleteOrg } from "./deleteOrg";
import { deletePerson } from "./deletePerson";
import { type MergeArgs, mergeOrgs, mergePersons } from "./merge";
import { createOrg, updateOrg } from "./orgsRepo";
import { createPerson, updatePerson } from "./personsRepo";
import {
  type OrgCreateInput,
  type OrgUpdateInput,
  orgDeleteInput,
  orgUpdateInput,
  type PersonCreateInput,
  type PersonUpdateInput,
  personCreateInput,
  personDeleteInput,
  personUpdateInput,
} from "./schemas";

type ActionResult = ActionResultOf<{ id: string }>;

export async function patchContactCustomFieldAction(
  input: ContactCustomFieldPatchInput,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = contactCustomFieldPatchInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: { id: ERROR_IDS.CONTACT_UPDATE_INPUT_INVALID } };
  }
  const result = await patchContactCustomField(db, toContactActor(actor), parsed.data, SIG());
  return result.ok ? { ok: true, value: result.value } : clientErr(result.error);
}

export async function createPersonAction(
  input: PersonCreateInput,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  if (!can(actor, "contact.create")) return clientErr(permDenied(actor, "contact.create"));

  const parsed = personCreateInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.CONTACT_CREATE_INPUT_INVALID } };

  const result = await guardWrite("createPersonAction", actor.id, async () =>
    createPerson(db, await loadContactActor(db, actor, SIG()), parsed.data, SIG()),
  );
  if (!result.ok) return clientErr(result.error);
  return { ok: true, value: { id: result.value.id } };
}

export async function updatePersonAction(
  input: PersonUpdateInput,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = personUpdateInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: { id: ERROR_IDS.CONTACT_UPDATE_INPUT_INVALID } };
  }

  const result = await updatePerson(db, toContactActor(actor), parsed.data, SIG());
  if (!result.ok) return clientErr(result.error);
  return { ok: true, value: { id: result.value.id } };
}

export async function deletePersonAction(
  input: { id: string },
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = personDeleteInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.CONTACT_NOT_FOUND } };

  const result = await deletePerson(db, toContactActor(actor), parsed.data.id, SIG());
  if (!result.ok) return clientErr(result.error);
  return { ok: true, value: { id: result.value.id } };
}

export async function createOrgAction(
  input: OrgCreateInput,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  if (!can(actor, "contact.create")) return clientErr(permDenied(actor, "contact.create"));

  const result = await guardWrite("createOrgAction", actor.id, async () =>
    createOrg(db, await loadContactActor(db, actor, SIG()), input, SIG()),
  );
  if (!result.ok) return clientErr(result.error);
  return { ok: true, value: { id: result.value.id } };
}

export async function updateOrgAction(
  input: OrgUpdateInput,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = orgUpdateInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: { id: ERROR_IDS.CONTACT_UPDATE_INPUT_INVALID } };
  }

  const result = await updateOrg(db, toContactActor(actor), parsed.data, SIG());
  if (!result.ok) return clientErr(result.error);
  return { ok: true, value: { id: result.value.id } };
}

export async function deleteOrgAction(
  input: { id: string },
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = orgDeleteInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.CONTACT_NOT_FOUND } };

  const result = await deleteOrg(db, toContactActor(actor), parsed.data.id, SIG());
  if (!result.ok) return clientErr(result.error);
  return { ok: true, value: { id: result.value.id } };
}

export async function mergePersonsAction(
  input: MergeArgs,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const result = await mergePersons(db, actor, input, SIG());
  if (!result.ok) return clientErr(result.error);
  return { ok: true, value: { id: result.value.id } };
}

export async function mergeOrgsAction(
  input: MergeArgs,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const result = await mergeOrgs(db, actor, input, SIG());
  if (!result.ok) return clientErr(result.error);
  return { ok: true, value: { id: result.value.id } };
}
