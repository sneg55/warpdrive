"use client";
import { useDroppable } from "@dnd-kit/core";
import type React from "react";
import type { DealStatus } from "@/constants/dealStatus";
import { cn } from "@/lib/utils";

export const DROP_ZONES = [
  { id: "deal-zone-lost", label: "Lost", tone: "text-red-600" },
  { id: "deal-zone-won", label: "Won", tone: "text-emerald-600" },
  { id: "deal-zone-move", label: "Move to", tone: "text-muted-foreground" },
] as const;

export function zoneToStatus(zoneId: string): "won" | "lost" | null {
  if (zoneId === "deal-zone-won") return "won";
  if (zoneId === "deal-zone-lost") return "lost";
  return null;
}

export function zoneTransition(
  zoneId: string,
  currentStatus: DealStatus | undefined,
): "won" | "lost" | null {
  const target = zoneToStatus(zoneId);
  return target === currentStatus ? null : target;
}

function Zone({ id, label, tone }: { id: string; label: string; tone: string }): React.ReactNode {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      data-drop-zone={id}
      className={cn(
        "flex-1 rounded-md border border-dashed py-3 text-center text-xs font-semibold uppercase tracking-wide transition-colors",
        tone,
        isOver ? "border-solid bg-accent/60" : "border-border",
      )}
    >
      {label}
    </div>
  );
}

export function DragDropZones({ active }: { active: boolean }): React.ReactNode {
  if (!active) return null;
  return (
    <section
      aria-label="Deal drop actions"
      className="fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t bg-background/95 px-4 py-2 backdrop-blur"
    >
      {DROP_ZONES.map((z) => (
        <Zone key={z.id} id={z.id} label={z.label} tone={z.tone} />
      ))}
    </section>
  );
}
