"use client";
import type React from "react";
import { SHORT_MONTH_DATE_FORMAT } from "@/constants/dateFormats";
import { formatDateTime } from "@/lib/formatDateTime";
import { useViewerZone } from "@/lib/useViewerZone";

export function GroupCreatedDate({ iso }: { iso: string }): React.ReactNode {
  const zone = useViewerZone();
  return zone === null ? "" : formatDateTime(iso, zone, SHORT_MONTH_DATE_FORMAT);
}
