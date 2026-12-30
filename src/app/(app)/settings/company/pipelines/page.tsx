import Link from "next/link";
import type { ReactNode } from "react";
import { PERMISSION_FLAGS } from "@/constants/permissionFlags";
import { STRINGS } from "@/constants/strings";
import { db } from "@/db/client";
import { CreatePipelineButton } from "@/features/pipelines/CreatePipelineButton";
import { requireManage } from "@/features/settings/adminGate";
import { isStageAddDealOn } from "@/features/settings/readStageAddDeal";
import { createContext } from "@/server/trpc/context";
import { createCaller } from "@/server/trpc/root";
import { SettingsCard, SettingsCardBody, SettingsCardHeader } from "../../SettingsSurface";
import { StageAddDealSwitch } from "./StageAddDealSwitch";

export const metadata = { title: STRINGS.settings.pipelines };

export default async function PipelinesSettingsPage(): Promise<ReactNode> {
  const ctx = await createContext();
  const { actor } = ctx;
  if (
    actor === null ||
    (actor.type !== "admin" && !actor.flags.has(PERMISSION_FLAGS.PIPELINE_MANAGE))
  ) {
    return <p className="text-sm text-destructive">{STRINGS.settings.requiresAdmin}</p>;
  }

  const caller = createCaller(ctx);
  const [pipelines, stageAddDealOn] = await Promise.all([
    caller.pipeline.list(),
    requireManage(actor).ok ? isStageAddDealOn(db, AbortSignal.timeout(5000)) : null,
  ]);

  return (
    <div className="space-y-4">
      <SettingsCard>
        <SettingsCardHeader
          title={STRINGS.settings.pipelines}
          description={STRINGS.settings.pipelinesDescription}
          actions={
            <CreatePipelineButton label={STRINGS.settings.createPipeline} onCreated="edit" />
          }
        />
        {pipelines.length === 0 ? (
          <SettingsCardBody>
            <p className="text-sm text-muted-foreground">{STRINGS.settings.noPipelinesYet}</p>
          </SettingsCardBody>
        ) : (
          <ul className="divide-y">
            {pipelines.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between px-4 py-3 transition-colors duration-150 ease-out hover:bg-accent/50 motion-reduce:transition-none"
              >
                <div>
                  <div className="text-sm font-medium">{p.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {p.stages.length} {p.stages.length === 1 ? "stage" : "stages"}
                  </div>
                </div>
                <Link
                  href={`/pipeline/${p.id}/edit`}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  {STRINGS.settings.editStages}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>
      {stageAddDealOn !== null && <StageAddDealSwitch enabled={stageAddDealOn} />}
    </div>
  );
}
