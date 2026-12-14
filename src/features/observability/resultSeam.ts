import { asClientError, type ReportedError } from "@/types/reportedError";
import { capture, currentRoute } from "./capture";
import { EVENTS } from "./events";

export type Reporter = (error?: ReportedError) => void;

function denialProps(denial: ReturnType<typeof asClientError>): Record<string, string> {
  const d = denial?.denial;
  if (d === undefined) return {};
  return d.kind === "flag" ? { denialFlag: d.flag } : { denialReason: d.reason };
}

export function withActionTelemetry(report: Reporter, surface: "app" | "deal"): Reporter {
  return (error) => {
    const client = asClientError(error);
    capture(EVENTS.actionFailed, {
      errorId: client?.id ?? "",
      surface,
      route: currentRoute(),
      ...denialProps(client),
    });
    report(error);
  };
}
