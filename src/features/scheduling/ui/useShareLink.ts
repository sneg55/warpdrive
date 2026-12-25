"use client";
import { useEffect, useRef, useState } from "react";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { readCsrfToken } from "@/utils/csrfCookie";
import { shareLinkAction } from "../actions";
import { SHARE_COPY } from "./failureCopy";
import { SCHEDULER_STRINGS } from "./strings";

export interface SharedLink {
  url: string;
  name: string;
}

interface ShareRequest {
  linkId: string;
  name: string;
  justCreated: boolean;
}

export function useShareLink({
  dealId,
  personId,
  omitHidden,
  onPicked,
}: {
  dealId: string | null;
  personId: string | null;
  omitHidden: boolean;
  onPicked: (link: SharedLink) => void;
}) {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const onPage = useRef(true);

  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);

  async function share({ linkId, name, justCreated }: ShareRequest): Promise<void> {
    setPending(true);
    setProblem(null);
    const result = await settleAction(() =>
      shareLinkAction(
        { linkId, dealId, personId, ...(omitHidden ? { omitHidden } : {}) },
        readCsrfToken(),
      ),
    );
    if (!onPage.current) return;
    setPending(false);
    if (result.ok) {
      onPicked({ url: result.value.url, name });
      return;
    }
    const reason = actionFailureMessage(SHARE_COPY, result.error);
    setProblem(justCreated ? `${SCHEDULER_STRINGS.share.createdNotShared} ${reason}` : reason);
  }

  return { pending, problem, share, dismiss: () => setProblem(null) };
}
