"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type React from "react";
import { type ChevronProps, DayPicker, type DayPickerProps } from "react-day-picker";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./Button";

const NAV_BUTTON = cn(
  buttonVariants({ variant: "ghost" }),
  "size-11 p-0 aria-disabled:pointer-events-none aria-disabled:opacity-40",
);

const CLASS_NAMES = {
  root: "w-full text-sm",
  months: "w-full",
  month: "grid w-full grid-cols-[2.75rem_1fr_2.75rem] items-center gap-y-1",
  month_caption: "text-center text-sm font-semibold",
  caption_label: "",
  button_previous: NAV_BUTTON,
  button_next: NAV_BUTTON,
  chevron: "size-4",
  month_grid: "col-span-3 w-full table-fixed border-collapse",
  weekday: "h-8 text-xs font-medium text-muted-foreground",
  day: "px-px py-0.5 text-center md:px-0.5",
  day_button:
    "mx-auto flex h-11 w-full items-center justify-center rounded-md tabular-nums outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground/60 aria-disabled:text-muted-foreground/60 motion-reduce:transition-none",
  today: "[&>button]:underline [&>button]:decoration-2 [&>button]:underline-offset-4",
  selected: "[&>button]:bg-primary [&>button]:font-semibold [&>button]:text-primary-foreground",
  outside: "",
  disabled: "",
  hidden: "invisible",
} as const;

function Chevron({ orientation, className }: ChevronProps): React.ReactElement {
  const Icon = orientation === "left" ? ChevronLeft : ChevronRight;
  return <Icon className={className} aria-hidden="true" />;
}

export function Calendar({ classNames, components, ...props }: DayPickerProps): React.ReactNode {
  return (
    <DayPicker
      navLayout="around"
      classNames={{ ...CLASS_NAMES, ...classNames }}
      components={{ Chevron, ...components }}
      {...props}
    />
  );
}
