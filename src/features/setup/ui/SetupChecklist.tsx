"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type React from "react";
import { useEffect, useState } from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { PageHeading } from "@/components/shell/PageHeading";
import { Button, buttonVariants } from "@/components/ui/Button";
import { SETUP_STEPS, type SetupStep } from "@/constants/setup";
import { SETUP_STRINGS as S } from "@/constants/setupStrings";
import { importWizardHref } from "@/features/import/wizardStart";
import { settleAction } from "@/lib/actionFailure";
import { readCsrfToken } from "@/utils/csrfCookie";
import { hideSetupAction, markSetupStepAction, type SetupActionResult } from "../actions";
import type { MailboxStep } from "../mailboxStep";
import type { SetupState } from "../setupState";
import { ChecklistRow } from "./ChecklistRow";
import { PipedriveFiles } from "./PipedriveFiles";
import { SetupStepRow } from "./SetupStepRow";

const CARD = "divide-y rounded-lg border bg-card shadow-sm";

function statusNote(state: SetupState): string | undefined {
  if (state.finished) return S.finished;
  return state.hidden ? S.hidden : undefined;
}

export function SetupChecklist({
  state,
  currency,
  mailbox,
}: {
  state: SetupState;
  currency: string;
  mailbox: MailboxStep;
}): React.ReactNode {
  const router = useRouter();
  const reportError = useActionError();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    router.refresh();
  }, [router]);

  async function save(change: () => Promise<SetupActionResult>): Promise<void> {
    setPending(true);
    const r = await settleAction(change);
    setPending(false);
    if (!r.ok) {
      reportError(r.error);
      return;
    }
    router.refresh();
  }

  const stepProps = (step: SetupStep) => ({
    status: state.steps[step],
    label: S[step],
    finished: state.finished,
    pending,
    onMark: (done: boolean) =>
      void save(() => markSetupStepAction({ step, done }, readCsrfToken())),
  });
  const dataOpen = state.steps.data === "open";
  const showFiles = dataOpen || state.files.some((f) => f.status !== "missing");

  return (
    <section className="max-w-3xl space-y-6">
      <PageHeading
        title={S.title}
        description={statusNote(state)}
        actions={
          state.finished ? undefined : (
            <div className="flex items-center gap-3">
              <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
                {S.progress(state.done, SETUP_STEPS.length)}
              </span>
              {!state.hidden && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => void save(() => hideSetupAction(readCsrfToken()))}
                >
                  {S.hide}
                </Button>
              )}
            </div>
          )
        }
      />
      <ul className={CARD}>
        <SetupStepRow {...stepProps("currency")} detail={S.currencyDetail(currency)} />
        <SetupStepRow
          {...stepProps("stages")}
          link={{ href: "/settings/company/pipelines", label: S.stagesLink }}
        />
        <SetupStepRow
          {...stepProps("team")}
          link={{ href: "/settings/users", label: S.teamLink }}
        />
        <SetupStepRow {...stepProps("data")}>
          {showFiles && <PipedriveFiles files={state.files} hasTeammates={state.hasTeammates} />}
          {dataOpen && (
            <div className="mt-3 flex items-center gap-2 pl-7">
              <span className="text-sm text-muted-foreground">{S.notPipedrive}</span>
              <Link
                href={importWizardHref({ source: "csv", target: "organization" })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {S.importCsv}
              </Link>
            </div>
          )}
        </SetupStepRow>
      </ul>
      {mailbox !== "unavailable" && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">{S.optional}</h2>
          <ul className={CARD}>
            <ChecklistRow
              status={mailbox === "connected" ? "done" : "open"}
              label={S.mailbox}
              className="px-5 py-4"
              actions={
                mailbox === "connected" ? null : (
                  <Link
                    href="/settings/email-sync"
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    {S.mailboxLink}
                  </Link>
                )
              }
            />
          </ul>
        </div>
      )}
    </section>
  );
}
