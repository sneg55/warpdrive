"use client";
import type React from "react";
import { useState } from "react";
import { createPersonAction } from "@/features/contacts/actions";
import { saveErrorMessage } from "@/features/inline-edit/saveError";
import { trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";
import { createPersonFailureMessage } from "../useParticipants";
import {
  type CreateOutcome,
  LinkedRecordEditor,
  type LinkedRecordText,
  type LinkedRef,
  type LinkOutcome,
} from "./LinkedRecordEditor";
import { useLinkDealRecord } from "./useLinkDealRecord";
import { useRefreshDealPerson } from "./useRefreshDealPerson";

const TEXT: LinkedRecordText = {
  label: "Person",
  hidden: "Hidden person",
  loading: "Loading people...",
  emptyPrompt: "Add person",
  placeholder: "Search or add a person",
  createLabel: (name) => `Add '${name}' as new person`,
  similarWarning: "Similar contact already exists.",
};

const LOAD_FAILED = "Could not load people.";

export function InlinePersonField({
  dealId,
  expectedUpdatedAt,
  person,
  personHidden = false,
  orgId,
}: {
  dealId: string;
  expectedUpdatedAt: string;
  person: LinkedRef | null;
  personHidden?: boolean;
  orgId: string | null;
}): React.ReactNode {
  const utils = trpc.useUtils();
  const linkDeal = useLinkDealRecord(dealId, expectedUpdatedAt);
  const refreshDealPerson = useRefreshDealPerson(dealId);
  const [editing, setEditing] = useState(false);
  const peopleQ = trpc.contacts.personOptions.useQuery(undefined, { enabled: editing });
  const orgPeopleQ = trpc.contacts.listPeopleForOrg.useQuery(
    { orgId: orgId ?? "" },
    { enabled: editing && orgId !== null },
  );
  const orgPeople = orgPeopleQ.data;
  const awaitingOrgPeople =
    orgId !== null && orgPeople === undefined && orgPeopleQ.isError !== true;

  function startEditing(): void {
    setEditing(true);
    if (peopleQ.isError) void peopleQ.refetch();
  }

  async function create(name: string): Promise<CreateOutcome> {
    const r = await createPersonAction(
      { name, orgId, emails: [], phones: [], customFields: {} },
      readCsrfToken(),
    );
    if (!r.ok) return { ok: false, message: createPersonFailureMessage(r.error) };
    void utils.contacts.personOptions.invalidate();
    if (orgId !== null) void utils.contacts.listPeopleForOrg.invalidate({ orgId });
    return { ok: true, id: r.value.id };
  }

  async function link(personId: string | null): Promise<LinkOutcome> {
    const r = await linkDeal({ personId });
    return r.ok ? { ok: true } : { ok: false, message: saveErrorMessage(r.error) };
  }

  return (
    <LinkedRecordEditor
      text={TEXT}
      current={person}
      currentHidden={personHidden}
      hrefFor={(id) => `/contacts/people/${id}`}
      options={awaitingOrgPeople ? undefined : peopleQ.data}
      loadError={peopleQ.isError ? LOAD_FAILED : null}
      onEdit={startEditing}
      defaultOptions={orgPeople?.map((p) => ({ id: p.id, name: p.name }))}
      create={create}
      link={link}
      onSaved={() => void refreshDealPerson()}
      prefillCurrent
      openOnEdit
    />
  );
}
