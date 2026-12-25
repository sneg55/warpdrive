"use client";
import { Copy } from "lucide-react";
import type React from "react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import type { IsoWeekday } from "@/constants/scheduling";
import { WEEKDAYS } from "./linkDraft";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.hours;

export function CopyHoursMenu({
  day,
  onCopy,
}: {
  day: IsoWeekday;
  onCopy: (to: IsoWeekday[]) => void;
}): React.ReactNode {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [ticked, setTicked] = useState<IsoWeekday[]>([]);

  function changeOpen(next: boolean): void {
    setTicked([]);
    setOpen(next);
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={T.copy(T.dayNames[day])}
          title={T.copyHeading}
          className="w-8 px-0 text-muted-foreground"
        >
          <Copy className="size-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={T.copyHeading} className="w-48 space-y-3 p-3">
        <p className="text-sm font-medium">{T.copyHeading}</p>
        <div className="space-y-2">
          {WEEKDAYS.filter((other) => other !== day).map((other) => (
            <div key={other} className="flex items-center gap-2 text-sm">
              <Checkbox
                id={`${id}-${other}`}
                label={T.dayNames[other]}
                checked={ticked.includes(other)}
                onCheckedChange={(on) =>
                  setTicked((before) =>
                    on ? [...before, other] : before.filter((kept) => kept !== other),
                  )
                }
              />
              <label htmlFor={`${id}-${other}`} className="cursor-pointer">
                {T.dayNames[other]}
              </label>
            </div>
          ))}
        </div>
        <Button
          size="sm"
          disabled={ticked.length === 0}
          onClick={() => {
            onCopy(ticked);
            changeOpen(false);
          }}
          className="w-full"
        >
          {T.apply}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
