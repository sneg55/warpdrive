"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useBrowserZone } from "@/lib/useBrowserZone";
import type { PublicFailure } from "./publicApi";
import { PUBLIC_SLOTS_KEY, usePublicSlots } from "./usePublicSlots";
import {
  dayOf,
  groupByDay,
  monthOf,
  monthRange,
  usesTwelveHours,
  type VisitorClock,
} from "./visitorTime";

export interface BookableWindow {
  start: string;
  end: string;
}

interface OpenMonths {
  first: string;
  last: string;
  shown: string;
}

export interface SlotPickerState {
  clock: VisitorClock | null;
  months: OpenMonths | null;
  today: string | null;
  day: string | null;
  days: Map<string, string[]>;
  loading: boolean;
  everLoaded: boolean;
  failure: PublicFailure | null;
  setZone: (zone: string) => void;
  showMonth: (month: string) => void;
  showDay: (day: string) => void;
  tryAgain: () => void;
  dropTaken: (start: string) => void;
  isTaken: (start: string) => boolean;
}

function openMonths(window: BookableWindow, zone: string, wanted: string | null): OpenMonths {
  const lastInstant = new Date(Date.parse(window.end) - 1).toISOString();
  const first = monthOf(window.start, zone);
  const last = monthOf(lastInstant, zone);
  if (wanted === null || wanted < first) return { first, last, shown: first };
  return { first, last, shown: wanted > last ? last : wanted };
}

interface SlotPickerOptions {
  basePath: string;
  window: BookableWindow;
  active: boolean;
  currentStart?: string;
}

export function useSlotPicker(options: SlotPickerOptions): SlotPickerState {
  const { basePath, window: bookable, active, currentStart } = options;
  const queryClient = useQueryClient();
  const browserZone = useBrowserZone();
  const [openedAt] = useState(() => new Date().toISOString());
  const [chosenZone, setZone] = useState<string | null>(null);
  const [wantedMonth, showMonth] = useState<string | null>(null);
  const [wantedDay, showDay] = useState<string | null>(null);
  const [taken, setTaken] = useState<string[]>([]);
  const [everLoaded, setEverLoaded] = useState(false);

  const zone = chosenZone ?? browserZone;
  const months = zone === null ? null : openMonths(bookable, zone, wantedMonth);
  const range = zone === null || months === null ? null : monthRange(months.shown, zone);
  const slots = usePublicSlots({ basePath, range, enabled: active });

  const answer = slots.data;
  if (answer?.ok === true && !everLoaded) setEverLoaded(true);
  const starts = answer?.ok === true ? answer.value : [];
  const free = starts.filter((start) => start !== currentStart && !taken.includes(start));
  const days = zone === null ? new Map<string, string[]>() : groupByDay(free, zone);
  const failed = answer?.ok === false;

  return {
    clock: zone === null ? null : { zone, hour12: usesTwelveHours(navigator.language) },
    months,
    today: zone === null ? null : dayOf(openedAt, zone),
    day: wantedDay !== null && days.has(wantedDay) ? wantedDay : null,
    days,
    loading: answer === undefined || (failed && slots.isFetching),
    everLoaded,
    failure: failed && !slots.isFetching ? answer.error : null,
    setZone,
    showMonth,
    showDay,
    tryAgain: () => void slots.refetch(),
    isTaken: (start) => taken.includes(start),
    dropTaken: (start) => {
      setTaken((before) => [...before, start]);
      void queryClient.invalidateQueries({ queryKey: [PUBLIC_SLOTS_KEY, basePath] });
    },
  };
}
