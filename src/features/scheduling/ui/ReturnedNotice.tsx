"use client";
import type React from "react";
import { useEffect, useState } from "react";
import { EMAIL_CONNECT_STATUS } from "@/constants/emailConnect";
import { SCHEDULING_PAGE_PATH } from "@/constants/scheduling";
import type { CalendarStatus } from "../calendarReads";
import { Notice } from "./Notice";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.returned;

export function useReturnedStatus(fromAddress: string | null): string | null {
  const [status] = useState(fromAddress);
  useEffect(() => {
    if (status !== null) window.history.replaceState(null, "", SCHEDULING_PAGE_PATH);
  }, [status]);
  return status;
}

export function ReturnedNotice({
  status,
  connection,
}: {
  status: string | null;
  connection: CalendarStatus | undefined;
}): React.ReactNode {
  if (status === EMAIL_CONNECT_STATUS.error) {
    return (
      <Notice tone="error" role="alert">
        <p>{T.failed}</p>
      </Notice>
    );
  }
  const synced = status === EMAIL_CONNECT_STATUS.ok;
  if (connection === undefined || (!synced && status !== EMAIL_CONNECT_STATUS.syncNotQueued)) {
    return null;
  }
  if (connection.state !== "ready") {
    return (
      <Notice tone="error" role="alert">
        <p>{T.noPermission}</p>
      </Notice>
    );
  }
  if (!synced) {
    return (
      <Notice tone="warning" role="alert">
        <p>{T.syncNotQueued}</p>
      </Notice>
    );
  }
  if (connection.problem !== null) return null;
  return (
    <Notice tone="plain" role="status">
      <p>{T.connected}</p>
    </Notice>
  );
}
