import { redirect } from "next/navigation";
import { EMAIL_CONNECT_PARAM } from "@/constants/emailConnect";
import { isSchedulerOn } from "@/features/scheduling/companySwitch";
import { SchedulerClient } from "@/features/scheduling/ui/SchedulerClient";
import { SCHEDULER_STRINGS } from "@/features/scheduling/ui/strings";
import { createContext } from "@/server/trpc/context";
import { createCaller } from "@/server/trpc/root";
import { ActivitiesToggle } from "../ActivitiesToggle";

const READ_TIMEOUT_MS = 5_000;
const ACTIVITIES_PATH = "/activities/list";

export const metadata = { title: SCHEDULER_STRINGS.title };

export default async function SchedulerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactNode> {
  const ctx = await createContext();
  if (ctx.actor === null) redirect("/login");
  if (!(await isSchedulerOn(ctx.db, AbortSignal.timeout(READ_TIMEOUT_MS))))
    redirect(ACTIVITIES_PATH);
  const { scheduling } = createCaller(ctx);
  const [params, links, unsent] = await Promise.all([
    searchParams,
    scheduling.links(),
    scheduling.unsent(),
  ]);
  const returned = params[EMAIL_CONNECT_PARAM];
  return (
    <div className="p-4">
      <h1 className="sr-only">{SCHEDULER_STRINGS.title}</h1>
      <ActivitiesToggle active="scheduler" />
      <SchedulerClient
        initialLinks={links}
        initialUnsent={unsent}
        returned={typeof returned === "string" ? returned : null}
      />
    </div>
  );
}
