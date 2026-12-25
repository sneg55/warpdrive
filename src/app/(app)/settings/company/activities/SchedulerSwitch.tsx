"use client";
import type React from "react";
import { STRINGS } from "@/constants/strings";
import { setSchedulerEnabledAction } from "@/features/settings/schedulerActions";
import { CompanySwitch } from "../CompanySwitch";

const S = STRINGS.settings;

export function SchedulerSwitch({ enabled }: { enabled: boolean }): React.ReactNode {
  return (
    <CompanySwitch
      label={S.schedulerEnabled}
      help={S.schedulerEnabledHelp}
      enabled={enabled}
      save={setSchedulerEnabledAction}
    />
  );
}
