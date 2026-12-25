import type { ActionFailureCopy } from "@/lib/actionFailure";
import { asClientError, type ReportedError } from "@/types/reportedError";
import { capture, currentRoute } from "./capture";
import { EVENTS } from "./events";

export type Reporter = (error?: ReportedError, copy?: ActionFailureCopy) => void;

function denialProps(denial: ReturnType<typeof asClientError>): Record<string, string> {
  const d = denial?.denial;
  if (d === undefined) return {};
  return d.kind === "flag" ? { denialFlag: d.flag } : { denialReason: d.reason };
}

export function withActionTelemetry(report: Reporter, surface: "app" | "deal"): Reporter {
  return (...reported) => {
    const client = asClientError(reported[0]);
    capture(EVENTS.actionFailed, {
      errorId: client?.id ?? "",
      surface,
      route: currentRoute(),
      ...denialProps(client),
    });
    report(...reported);
  };
}
