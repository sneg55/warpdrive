"use client";
import { CalendarX2 } from "lucide-react";
import type React from "react";
import { useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { NarrowCard } from "./PublicCard";
import { reloadPage } from "./reloadPage";
import { PUBLIC_STRINGS as T } from "./strings";
import { useFocusOnMount } from "./useFocusOnMount";

export function Unavailable({
  reason,
  takesFocus = false,
}: {
  reason: "unavailable" | "limited";
  takesFocus?: boolean;
}): React.ReactNode {
  const headingRef = useFocusOnMount<HTMLHeadingElement>(takesFocus);
  useEffect(() => {
    document.title = T.untitled;
  }, []);
  const limited = reason === "limited";
  return (
    <NarrowCard className="space-y-3 py-12 text-center">
      <CalendarX2 className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-display leading-tight tracking-tight text-balance outline-none"
      >
        {limited ? T.tooManyRequests : T.unavailable}
      </h1>
      {!limited && (
        <p className="text-sm text-balance text-muted-foreground">{T.unavailableHint}</p>
      )}
      <Button variant="outline" onClick={reloadPage} className="mt-3 h-11 md:h-9">
        {T.tryAgain}
      </Button>
    </NarrowCard>
  );
}
