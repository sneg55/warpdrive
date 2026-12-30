"use client";
import type React from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { STRINGS } from "@/constants/strings";
import { QuickAddContact } from "./QuickAddContact";

const S = STRINGS.contacts;

const COPY = {
  person: { emptyTitle: S.emptyTitle, emptyBody: S.empty, filteredTitle: S.filteredTitle },
  org: { emptyTitle: S.orgsEmptyTitle, emptyBody: S.orgsEmpty, filteredTitle: S.orgsFilteredTitle },
} as const;

export function ContactsNothingYet({ kind }: { kind: "person" | "org" }): React.ReactNode {
  return (
    <EmptyState
      title={COPY[kind].emptyTitle}
      body={COPY[kind].emptyBody}
      action={<QuickAddContact kind={kind} />}
    />
  );
}

export function ContactsNoMatch({
  kind,
  onClearFilter,
}: {
  kind: "person" | "org";
  onClearFilter: () => void;
}): React.ReactNode {
  return (
    <EmptyState
      title={COPY[kind].filteredTitle}
      body={S.filteredBody}
      action={
        <Button type="button" size="sm" variant="outline" onClick={onClearFilter}>
          {S.clearFilter}
        </Button>
      }
    />
  );
}
