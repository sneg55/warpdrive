import Link from "next/link";
import type React from "react";
import { Button, buttonVariants } from "@/components/ui/Button";
import { SETUP_STRINGS as S } from "@/constants/setupStrings";
import type { SetupStepStatus } from "../setupState";
import { ChecklistRow } from "./ChecklistRow";

export interface SetupStepRowProps {
  status: SetupStepStatus;
  label: string;
  detail?: string;
  link?: { href: string; label: string };
  finished: boolean;
  pending: boolean;
  onMark: (done: boolean) => void;
  children?: React.ReactNode;
}

export function SetupStepRow({
  status,
  label,
  detail,
  link,
  finished,
  pending,
  onMark,
  children,
}: SetupStepRowProps): React.ReactNode {
  const open = status === "open";
  return (
    <ChecklistRow
      status={open ? "open" : "done"}
      label={label}
      detail={detail}
      className="px-5 py-4"
      actions={
        <>
          {open && link !== undefined && (
            <Link href={link.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {link.label}
            </Link>
          )}
          {open && !finished && (
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              aria-label={S.markDoneLabel(label)}
              onClick={() => onMark(true)}
            >
              {S.markDone}
            </Button>
          )}
          {status === "marked" && !finished && (
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              aria-label={S.undoMarkLabel(label)}
              onClick={() => onMark(false)}
            >
              {S.undoMark}
            </Button>
          )}
        </>
      }
    >
      {children}
    </ChecklistRow>
  );
}
