"use client";
import type React from "react";
import { STRINGS } from "@/constants/strings";
import { setRequireLostReasonAction } from "@/features/settings/lostReasonActions";
import { CompanySwitch } from "../CompanySwitch";

const S = STRINGS.settings;

export function RequireLostReasonToggle({ enabled }: { enabled: boolean }): React.ReactNode {
  return (
    <CompanySwitch
      label={S.requireLostReason}
      help={S.requireLostReasonHelp}
      enabled={enabled}
      save={setRequireLostReasonAction}
    />
  );
}
