"use client";
import type React from "react";
import { STRINGS } from "@/constants/strings";
import { setStageAddDealEnabledAction } from "@/features/settings/stageAddDealActions";
import { CompanySwitch } from "../CompanySwitch";

const S = STRINGS.settings;

export function StageAddDealSwitch({ enabled }: { enabled: boolean }): React.ReactNode {
  return (
    <CompanySwitch
      label={S.stageAddDeal}
      help={S.stageAddDealHelp}
      enabled={enabled}
      save={setStageAddDealEnabledAction}
    />
  );
}
