"use client";
import type React from "react";
import { sideBySide } from "@/features/activities/agendaLayout";
import { isoToDayLabel } from "@/features/activities/dayHeading";
import { HOUR_HEIGHT_PX } from "@/features/activities/weekAgenda";
import { cn } from "@/lib/utils";
import { clock } from "../linkSummary";
import type { Interval } from "../slots";
import { clockIn, whenIn } from "./ownerTime";
import { SCHEDULER_STRINGS } from "./strings";
import {
  blockOn,
  CELL_MINUTES,
  DAY_HEIGHT_PX,
  dayCells,
  type GridBlock,
  type GridCell,
  meetingBlockOn,
} from "./weekTimes";

const T = SCHEDULER_STRINGS.grid;
const CELL_HEIGHT_PX = (HOUR_HEIGHT_PX * CELL_MINUTES) / 60;
const SHORTEST_BUSY_PX = 3;

export interface OfferedTimes {
  zone: string;
  now: Date;
  busy: Interval[];
  starts: string[];
  durationMinutes: number;
  crowded: ReadonlySet<string>;
  clashing: ReadonlySet<string>;
  onToggle: (start: string) => void;
}

function heightOf({ topPx, endPx }: GridBlock): React.CSSProperties {
  return { top: topPx, height: endPx - topPx };
}

function Cell({
  day,
  cell,
  chosen,
  position,
  tabStop,
  onToggle,
  onFocus,
  onKeyDown,
}: {
  day: string;
  cell: GridCell;
  chosen: boolean;
  position: string;
  tabStop: boolean;
  onToggle: (start: string) => void;
  onFocus: () => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
}): React.ReactNode {
  const { start, state, minute } = cell;
  const usable = chosen || state === "free";
  const name = T.cell(isoToDayLabel(day), clock(minute));
  return (
    <button
      type="button"
      data-cell={position}
      tabIndex={tabStop ? 0 : -1}
      aria-label={`${name}${chosen ? "" : T.cellState[state]}`}
      aria-pressed={chosen}
      aria-disabled={!usable}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onClick={() => {
        if (usable && start !== null) onToggle(start);
      }}
      className={cn(
        "absolute inset-x-0 border-t outline-none focus-visible:z-30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        minute % 60 === 0 ? "border-border/60" : "border-dotted border-border/40",
        state === "free" && "hover:bg-link/10",
        (state === "past" || state === "missing") && "cursor-not-allowed bg-muted/70",
        state === "busy" && "cursor-not-allowed",
      )}
      style={{ top: (minute / CELL_MINUTES) * CELL_HEIGHT_PX, height: CELL_HEIGHT_PX }}
    />
  );
}

export function GridDay({
  day,
  dayIndex,
  times,
  activeCell,
  onActivate,
  onKeyDown,
}: {
  day: string;
  dayIndex: number;
  times: OfferedTimes;
  activeCell: number | null;
  onActivate: (cell: number) => void;
  onKeyDown: (event: React.KeyboardEvent, cell: number) => void;
}): React.ReactNode {
  const { zone, now, busy, starts, durationMinutes, crowded, onToggle } = times;
  const cells = dayCells(day, { zone, now, busy });
  const busyBlocks = busy.flatMap((block) => blockOn(day, zone, block) ?? []);
  const offered = starts.flatMap((start) => {
    const block = meetingBlockOn(day, zone, start, durationMinutes);
    return block === null ? [] : [{ ...block, start }];
  });
  return (
    <div className="relative border-l border-border" style={{ height: DAY_HEIGHT_PX }}>
      {cells.map((cell, index) => (
        <Cell
          key={cell.minute}
          day={day}
          cell={cell}
          chosen={cell.start !== null && starts.includes(cell.start)}
          position={`${dayIndex}-${index}`}
          tabStop={index === activeCell}
          onToggle={onToggle}
          onFocus={() => onActivate(index)}
          onKeyDown={(event) => onKeyDown(event, index)}
        />
      ))}
      {busyBlocks.map(({ topPx, endPx }) => (
        <div
          key={`${topPx}-${endPx}`}
          data-busy-block
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0.5 z-10 rounded-sm bg-muted-foreground/30"
          style={heightOf({ topPx, endPx: Math.max(endPx, topPx + SHORTEST_BUSY_PX) })}
        />
      ))}
      {sideBySide(offered).map(({ start, leftPct, widthPct, ...block }) => (
        <button
          key={start}
          type="button"
          tabIndex={-1}
          aria-label={T.removeFromGrid(whenIn(start, zone, now))}
          onClick={() => onToggle(start)}
          className={cn(
            "absolute z-20 flex items-start overflow-hidden rounded-sm border border-link bg-[color-mix(in_srgb,var(--link)_16%,hsl(var(--card)))] px-1 py-0.5 text-[11px] font-semibold leading-tight text-link tabular-nums outline-none hover:bg-[color-mix(in_srgb,var(--link)_28%,hsl(var(--card)))]",
            crowded.has(start) && "border-dashed",
          )}
          style={{ ...heightOf(block), left: `${leftPct}%`, width: `${widthPct}%` }}
        >
          {clockIn(start, zone)}
        </button>
      ))}
    </div>
  );
}
