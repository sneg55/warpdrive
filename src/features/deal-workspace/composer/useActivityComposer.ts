"use client";
import { useRef, useState } from "react";
import { ERROR_IDS } from "@/constants/errorIds";
import { createActivityAction, editActivityAction } from "@/features/activities/actions";
import {
  ACTIVITY_CREATE_COPY,
  ACTIVITY_SAVE_COPY,
} from "@/features/activities/activityFailureCopy";
import { followUpLinksOf, useFollowUpAfterDone } from "@/features/activities/followUpAfterDone";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { useInvalidateActivityLists } from "@/features/activities/useInvalidateActivityLists";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { useResolvedZone } from "@/lib/useViewerZone";
import { readCsrfToken } from "@/utils/csrfCookie";
import {
  buildActivityInput,
  buildActivityUpdateInput,
  buildEditLinkTargets,
  buildLinkTargets,
  changesTimes,
  draftOf,
  missingFrom,
} from "./composerHelpers";
import { endsBeforeStart } from "./composerTimes";
import type { LinkKind, LinkValue } from "./LinkChips";
import { buildParticipantOptions } from "./participantOptions";
import { useComposerAvailability } from "./useComposerAvailability";
import { useComposerTimes } from "./useComposerTimes";

export interface ActivityComposerProps {
  dealId: string | null;
  leadId?: string | null;
  personId: string | null;
  orgId: string | null;
  personName?: string;
  dealTitle?: string;
  orgName?: string;
  onCreated: () => void;
  onCancel?: () => void;
  editing?: EditableActivity | null;
}

export function useActivityComposer(props: ActivityComposerProps) {
  const { dealId, leadId, personId, orgId, personName, dealTitle, orgName } = props;
  const { onCreated, onCancel } = props;
  const editing = props.editing ?? null;

  const invalidateActivityLists = useInvalidateActivityLists();
  const promptAfterDone = useFollowUpAfterDone();
  const types = trpc.activities.listTypes.useQuery().data ?? [];
  const owners = trpc.identity.assignableUsers.useQuery().data ?? [];
  const orgPeople = trpc.contacts.listPeopleForOrg.useQuery(
    { orgId: orgId ?? "" },
    { enabled: orgId !== null },
  );
  const participantOptions = buildParticipantOptions(
    orgId !== null ? (orgPeople.data ?? []) : [],
    personId,
    personName,
  );

  const currentZone = useResolvedZone();
  const [openedZone] = useState(currentZone);
  const zone = editing === null ? currentZone : openedZone;
  const [opened, setOpened] = useState(() => (editing === null ? null : draftOf(editing, zone)));

  const [typeId, setTypeId] = useState(opened?.typeId ?? "");
  const [subject, setSubject] = useState(opened?.subject ?? "");
  const [subjectEdited, setSubjectEdited] = useState(opened !== null);
  const [priority, setPriority] = useState(opened?.priority ?? "");
  const { resetTimes, ...times } = useComposerTimes(opened, zone);
  const { startDate, startTime, endDate, endTime } = times;
  const [location, setLocation] = useState(opened?.location ?? "");
  const [note, setNote] = useState(opened?.note ?? "");
  const [videoCallUrl, setVideoCallUrl] = useState(opened?.videoCallUrl ?? "");
  const [ownerId, setOwnerId] = useState(opened?.ownerId ?? "");
  const [participants, setParticipants] = useState<string[]>(
    opened?.participants ?? (personId !== null ? [personId] : []),
  );
  const [links, setLinks] = useState<LinkValue>(
    opened?.links ?? { deal: dealId, person: personId, org: orgId },
  );
  const [done, setDone] = useState(opened?.done ?? false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const unconfirmedKeys = useRef<ReadonlySet<string>>(new Set());

  function noteRewrittenByEditor(html: string): void {
    if (opened !== null && note === opened.note) setOpened({ ...opened, note: html });
  }

  const pageLinks = { dealId, personId, orgId, dealTitle, personName, orgName };
  const linkTargets =
    editing === null
      ? buildLinkTargets(dealId, personId, orgId, {
          deal: dealTitle,
          person: personName,
          org: orgName,
        })
      : buildEditLinkTargets(editing, pageLinks);
  function setLink(kind: LinkKind, id: string | null): void {
    setLinks((prev) => ({ ...prev, [kind]: id }));
  }

  const busy = useComposerAvailability({
    ownerId,
    startDate,
    startTime,
    endDate,
    endTime,
    zone,
  });

  const effectiveTypeId = typeId === "" ? (types[0]?.id ?? "") : typeId;
  const typeName = types.find((t) => t.id === effectiveTypeId)?.name ?? "";
  const subjectValue = subjectEdited ? subject : subject === "" ? typeName : subject;

  function draft() {
    return {
      typeId: effectiveTypeId,
      subject: subjectValue,
      priority,
      startDate,
      startTime,
      endDate,
      endTime,
      links,
      leadId: leadId ?? null,
      location,
      note,
      videoCallUrl,
      done,
      ownerId,
      participants,
    };
  }

  function resetForNext(): void {
    setSubject("");
    setSubjectEdited(false);
    setNote("");
    setLocation("");
    resetTimes();
    setVideoCallUrl("");
    setPriority("");
    setOwnerId("");
    setParticipants(personId !== null ? [personId] : []);
    setLinks({ deal: dealId, person: personId, org: orgId });
    setDone(false);
  }

  async function submit(): Promise<void> {
    const missing = missingFrom(draft());
    if (missing !== null) {
      setError(missing);
      return;
    }
    const changes =
      editing !== null && opened !== null
        ? buildActivityUpdateInput(editing.id, opened, draft(), zone, unconfirmedKeys.current)
        : null;
    if (editing !== null && changes === null) {
      onCancel?.();
      return;
    }
    const copy = editing === null ? ACTIVITY_CREATE_COPY : ACTIVITY_SAVE_COPY;
    if ((changes === null || changesTimes(changes)) && endsBeforeStart(times, zone)) {
      setError(actionFailureMessage(copy, { id: ERROR_IDS.ACTIVITY_END_BEFORE_START }));
      return;
    }
    setPending(true);
    setError(null);
    const csrf = readCsrfToken();
    const r = await settleAction(() =>
      changes !== null
        ? editActivityAction(changes, csrf)
        : createActivityAction(buildActivityInput(draft(), zone), csrf),
    );
    if (!r.ok) {
      if (changes !== null && r.error.id === ERROR_IDS.UI_ACTION_UNCONFIRMED) {
        unconfirmedKeys.current = new Set([...unconfirmedKeys.current, ...Object.keys(changes)]);
      }
      setPending(false);
      setError(actionFailureMessage(copy, r.error));
      return;
    }
    try {
      await invalidateActivityLists();
    } finally {
      setPending(false);
    }
    if (editing === null) resetForNext();
    onCreated();
    if (editing !== null && changes?.done === true && opened?.done === false) {
      promptAfterDone(followUpLinksOf(editing));
    }
  }

  function duplicate(): void {
    setSubject(subjectValue);
    setSubjectEdited(true);
    setDone(false);
    setError(null);
  }

  return {
    types,
    owners,
    participantOptions,
    linkTargets,
    subjectValue,
    setSubject,
    setSubjectEdited,
    effectiveTypeId,
    setTypeId,
    ...times,
    busy,
    priority,
    setPriority,
    participants,
    setParticipants,
    location,
    setLocation,
    videoCallUrl,
    setVideoCallUrl,
    note,
    setNote,
    noteRewrittenByEditor,
    ownerId,
    setOwnerId,
    links,
    setLink,
    error,
    done,
    setDone,
    pending,
    submit,
    duplicate,
  };
}
