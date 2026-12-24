"use client";
import { X } from "lucide-react";
import type React from "react";
import { Input } from "@/components/ui/Input";
import { useVideoCallLinkBase } from "@/features/activities/VideoCallLinkBaseProvider";
import { newVideoCallLink } from "@/features/activities/videoCallUrl";

interface Props {
  value: string;
  onChange: (v: string) => void;
}

export function VideoCallField({ value, onChange }: Props): React.ReactNode {
  const base = useVideoCallLinkBase();
  return (
    <div className="flex items-center gap-1.5 text-sm">
      <Input
        type="text"
        inputMode="url"
        aria-label="Video call link"
        placeholder="Paste a video call link"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value === "" && base !== null && (
        <button
          type="button"
          onClick={() => onChange(newVideoCallLink(base))}
          className="shrink-0 rounded-md border px-2.5 py-1.5 text-muted-foreground transition-transform hover:text-foreground active:scale-[0.96]"
        >
          Generate link
        </button>
      )}
      {value !== "" && (
        <button
          type="button"
          aria-label="Remove video call link"
          onClick={() => onChange("")}
          className="rounded text-muted-foreground hover:text-foreground"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
