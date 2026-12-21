"use client";
import { useRouter } from "next/navigation";
import { ERROR_IDS } from "@/constants/errorIds";
import { createPersonAction } from "@/features/contacts/actions";
import type { DealParticipant } from "@/features/deal-workspace/participantsList";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { trpc } from "@/lib/trpc-client";
import type { ClientError } from "@/types/actionResult";
import { readCsrfToken } from "@/utils/csrfCookie";
import { addParticipantAction, removeParticipantAction } from "./actions";

export type ParticipantMutation = (personId: string) => Promise<string | null>;

function failureText(error: ClientError, fallback: (id: string) => string): string {
  if (error.id === ERROR_IDS.PERM_DENIED) return deniedContent(error.denial).body;
  return fallback(error.id);
}

export function createPersonFailureMessage(error: ClientError): string {
  if (error.id === ERROR_IDS.CF_VALUE_INVALID) {
    return "This workspace requires more person fields; add the person under Contacts first.";
  }
  return failureText(error, (id) => `Could not create person (${id})`);
}

export function useParticipants(
  dealId: string,
  orgId: string | null,
): {
  participants: DealParticipant[];
  add: ParticipantMutation;
  remove: ParticipantMutation;
  createAndAdd: (name: string) => Promise<string | null>;
} {
  const router = useRouter();
  const utils = trpc.useUtils();
  const participantsQ = trpc.deal.participants.useQuery({ dealId });
  const participants = participantsQ.data ?? [];

  async function refresh(): Promise<void> {
    await Promise.all([
      utils.deal.participants.invalidate({ dealId }),
      utils.intercom.list.invalidate(),
      utils.brevo.list.invalidate(),
    ]);
    router.refresh();
  }

  async function link(personId: string): Promise<ClientError | null> {
    const r = await addParticipantAction({ dealId, personId, role: null }, readCsrfToken());
    if (!r.ok) return r.error;
    await refresh();
    return null;
  }

  async function add(personId: string): Promise<string | null> {
    const failure = await link(personId);
    return failure === null
      ? null
      : failureText(failure, (id) => `Could not link participant (${id})`);
  }

  async function remove(personId: string): Promise<string | null> {
    const r = await removeParticipantAction({ dealId, personId }, readCsrfToken());
    if (!r.ok) return failureText(r.error, (id) => `Could not remove participant (${id})`);
    await refresh();
    return null;
  }

  async function createAndAdd(name: string): Promise<string | null> {
    const r = await createPersonAction(
      { name, orgId, emails: [], phones: [], customFields: {} },
      readCsrfToken(),
    );
    if (!r.ok) return createPersonFailureMessage(r.error);
    await Promise.all([
      utils.contacts.personOptions.invalidate(),
      orgId !== null ? utils.contacts.listPeopleForOrg.invalidate({ orgId }) : undefined,
    ]);
    const linkError = await link(r.value.id);
    if (linkError !== null) {
      const createdNotice = `${name} was created but could not be linked`;
      if (linkError.id === ERROR_IDS.PERM_DENIED) {
        return `${createdNotice}. ${deniedContent(linkError.denial).body}`;
      }
      return `${createdNotice} (${linkError.id})`;
    }
    return null;
  }

  return { participants, add, remove, createAndAdd };
}
