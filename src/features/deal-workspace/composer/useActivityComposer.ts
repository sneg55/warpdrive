"use client";
import { useState } from "react";
import { createActivityAction, editActivityAction } from "@/features/activities/actions";
import {
  ACTIVITY_CREATE_COPY,
  ACTIVITY_SAVE_COPY,
} from "@/features/activities/activityFailureCopy";
import { followUpLinksOf, useFollowUpAfterDone } from "@/features/activities/followUpAfterDone";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { useInvalidateActivityLists } from "@/features/activities/useInvalidateActivityLists";
import { normalizeVideoCallUrl } from "@/features/activities/videoCallUrl";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { useResolvedZone } from "@/lib/useViewerZone";
import { zonedYmd } from "@/lib/zonedDay";
import { readCsrfToken } from "@/utils/csrfCookie";
import {
  buildActivityInput,
  buildActivityUpdateInput,
  buildEditLinkTargets,
  buildLinkTargets,
  draftOf,
} from "./composerHelpers";
import type { LinkKind, LinkValue } from "./LinkChips";
import { buildParticipantOptions } from "./participantOptions";
import { useComposerAvailability } from "./useComposerAvailability";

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
  const [pickedStartDate, setStartDate] = useState(opened?.startDate ?? null);
  const startDate = pickedStartDate ?? zonedYmd(new Date(), zone);
  const [startTime, setStartTime] = useState(opened?.startTime ?? "");
  const [endTime, setEndTime] = useState(opened?.endTime ?? "");
  const [endDate, setEndDate] = useState(opened?.endDate ?? "");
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
    setStartDate(null);
    setStartTime("");
    setEndTime("");
    setEndDate("");
    setVideoCallUrl("");
    setPriority("");
    setOwnerId("");
    setParticipants(personId !== null ? [personId] : []);
    setLinks({ deal: dealId, person: personId, org: orgId });
    setDone(false);
  }

  async function submit(): Promise<void> {
    if (subjectValue.trim() === "") {
      setError("Subject is required");
      return;
    }
    if (effectiveTypeId === "") {
      setError("Activity type unavailable");
      return;
    }
    if (startDate.trim() === "") {
      setError("Date is required");
      return;
    }
    if (videoCallUrl.trim() !== "" && normalizeVideoCallUrl(videoCallUrl) === null) {
      setError("Enter a valid video call link");
      return;
    }
    const changes =
      editing !== null && opened !== null
        ? buildActivityUpdateInput(editing.id, opened, draft(), zone)
        : null;
    if (editing !== null && changes === null) {
      onCancel?.();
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
      setPending(false);
      setError(
        actionFailureMessage(editing !== null ? ACTIVITY_SAVE_COPY : ACTIVITY_CREATE_COPY, r.error),
      );
      return;
    }
    try {
      await invalidateActivityLists();
    } finally {
      setPending(false);
    }
    if (editing === null) resetForNext();
    onCreated();
    if (editing !== null && changes?.done === true) promptAfterDone(followUpLinksOf(editing));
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
    startDate,
    setStartDate,
    startTime,
    setStartTime,
    endTime,
    setEndTime,
    endDate,
    setEndDate,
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
