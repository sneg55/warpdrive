"use client";
import type React from "react";
import { useRef, useState } from "react";
import { DropdownMenu, DropdownMenuContent } from "@/components/ui/dropdown-menu";
import { LinkEditorDialog } from "./LinkEditorDialog";
import { ShareLinkItems } from "./ShareLinkItems";
import { ShareNotice } from "./ShareNotice";
import { type ShareAppearance, ShareTrigger } from "./ShareTrigger";
import { type SharedLink, useShareLink } from "./useShareLink";

export function ShareLinkMenu({
  dealId,
  personId,
  onPicked,
  onOpen,
  appearance,
  omitHidden = false,
}: {
  appearance: ShareAppearance;
  omitHidden?: boolean;
  dealId: string | null;
  personId: string | null;
  onPicked: (link: SharedLink) => void;
  onOpen?: () => void;
}): React.ReactNode {
  const [open, setOpen] = useState(false);
  const [offering, setOffering] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { pending, problem, share, dismiss } = useShareLink({
    dealId,
    personId,
    omitHidden,
    onPicked,
  });

  return (
    <>
      <ShareNotice
        open={problem !== null}
        onDismiss={dismiss}
        anchor={
          <DropdownMenu
            open={open}
            onOpenChange={(next) => {
              if (next && pending) return;
              if (next) {
                dismiss();
                onOpen?.();
              }
              setOpen(next);
            }}
          >
            <ShareTrigger ref={trigger} appearance={appearance} pending={pending} />
            <DropdownMenuContent align="start" className="w-64">
              <ShareLinkItems
                onChoose={(link) =>
                  void share({ linkId: link.id, name: link.meetingName, justCreated: false })
                }
                onOfferTimes={() => setOffering(true)}
              />
            </DropdownMenuContent>
          </DropdownMenu>
        }
      >
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      </ShareNotice>
      {offering && (
        <LinkEditorDialog
          mode={{ type: "create", kind: "specific" }}
          onClose={() => setOffering(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
          onSaved={(link) => void share({ linkId: link.id, name: link.name, justCreated: true })}
        />
      )}
    </>
  );
}
