"use client";
import { useState } from "react";
import { zonedYmd } from "@/lib/zonedDay";
import { type ShownTimes, withStart } from "./composerTimes";

interface PickedTimes extends Omit<ShownTimes, "startDate"> {
  startDate: string | null;
  hiddenLength: number | null;
}

const NOTHING_PICKED: PickedTimes = {
  startDate: null,
  startTime: "",
  endDate: "",
  endTime: "",
  hiddenLength: null,
};

function pickedFrom({ startDate, startTime, endDate, endTime }: ShownTimes): PickedTimes {
  return { startDate, startTime, endDate, endTime, hiddenLength: null };
}

export function useComposerTimes(opened: ShownTimes | null, zone: string) {
  const [picked, setPicked] = useState(() =>
    opened === null ? NOTHING_PICKED : pickedFrom(opened),
  );
  const today = zonedYmd(new Date(), zone);

  function setStart(change: Partial<Pick<ShownTimes, "startDate" | "startTime">>): void {
    setPicked((prev) => ({
      ...withStart({ ...prev, startDate: prev.startDate ?? today }, change, zone),
      startDate: change.startDate ?? prev.startDate,
    }));
  }
  function setEnd(change: Partial<Pick<ShownTimes, "endDate" | "endTime">>): void {
    setPicked((prev) => ({ ...prev, ...change, hiddenLength: null }));
  }

  return {
    startDate: picked.startDate ?? today,
    startTime: picked.startTime,
    endDate: picked.endDate,
    endTime: picked.endTime,
    setStartDate: (startDate: string) => setStart({ startDate }),
    setStartTime: (startTime: string) => setStart({ startTime }),
    setEndDate: (endDate: string) => setEnd({ endDate }),
    setEndTime: (endTime: string) => setEnd({ endTime }),
    resetTimes: () => setPicked(NOTHING_PICKED),
  };
}
