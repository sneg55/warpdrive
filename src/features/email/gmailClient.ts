import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import { gmailFailureContext } from "./gmailFailure";
import {
  type GmailMessage,
  gmailMessageSchema,
  gmailProfileSchema,
  gmailThreadSchema,
  type HistoryList,
  historyListSchema,
  type MessageList,
  messageListSchema,
  type SendResult,
  sendResultSchema,
} from "./gmailSchemas";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export interface GmailClient {
  historyList(a: {
    startHistoryId: string;
    pageToken?: string;
    signal: AbortSignal;
  }): Promise<Result<HistoryList, AppError>>;

  getMessage(a: { id: string; signal: AbortSignal }): Promise<Result<GmailMessage, AppError>>;

  getThread(a: {
    id: string;
    signal: AbortSignal;
  }): Promise<Result<{ id: string; messages: { id: string; labelIds: string[] }[] }, AppError>>;

  sendRaw(a: {
    rawBase64: string;
    threadId?: string;
    signal: AbortSignal;
  }): Promise<Result<SendResult, AppError>>;

  searchByRfc822(a: {
    messageIdHeader: string;
    signal: AbortSignal;
  }): Promise<Result<MessageList, AppError>>;

  getAttachment(a: {
    messageId: string;
    attachmentId: string;
    signal: AbortSignal;
  }): Promise<Result<{ dataBase64: string }, AppError>>;

  listMessages(a: {
    q?: string;
    pageToken?: string;
    includeSpamTrash?: boolean;
    signal: AbortSignal;
  }): Promise<Result<MessageList, AppError>>;

  getProfile(a: { signal: AbortSignal }): Promise<Result<{ historyId: string }, AppError>>;

  trashThread(a: {
    threadId: string;
    signal: AbortSignal;
  }): Promise<Result<{ id: string }, AppError>>;
}

async function gmailFetch<T>(
  url: string,
  init: RequestInit,
  schema: { parse: (u: unknown) => T },
  signal: AbortSignal,
): Promise<Result<T, AppError>> {
  const res = await fetch(url, { ...init, signal });
  signal.throwIfAborted();
  if (!res.ok) {
    return err(
      new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "gmail call failed", {
        ...(await gmailFailureContext(res)),
      }),
    );
  }
  const body: unknown = await res.json();
  signal.throwIfAborted();
  try {
    return ok(schema.parse(body));
  } catch {
    return err(
      new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "gmail response failed schema validation", {
        body,
      }),
    );
  }
}

export function createGmailClient(accessToken: string): GmailClient {
  const auth = { Authorization: `Bearer ${accessToken}` } as const;

  return {
    historyList({ startHistoryId, pageToken, signal }) {
      const p = new URLSearchParams({ startHistoryId });
      if (pageToken !== undefined) p.set("pageToken", pageToken);
      return gmailFetch(
        `${API}/history?${p.toString()}`,
        { headers: auth },
        historyListSchema,
        signal,
      );
    },

    getMessage({ id, signal }) {
      return gmailFetch(
        `${API}/messages/${id}?format=full`,
        { headers: auth },
        gmailMessageSchema,
        signal,
      );
    },

    getThread({ id, signal }) {
      return gmailFetch(
        `${API}/threads/${id}?format=metadata`,
        { headers: auth },
        gmailThreadSchema,
        signal,
      );
    },

    sendRaw({ rawBase64, threadId, signal }) {
      const body = threadId !== undefined ? { raw: rawBase64, threadId } : { raw: rawBase64 };
      return gmailFetch(
        `${API}/messages/send`,
        {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify(body),
        },
        sendResultSchema,
        signal,
      );
    },

    searchByRfc822({ messageIdHeader, signal }) {
      const p = new URLSearchParams({ q: `rfc822msgid:${messageIdHeader}` });
      return gmailFetch(
        `${API}/messages?${p.toString()}`,
        { headers: auth },
        messageListSchema,
        signal,
      );
    },

    getAttachment({ messageId, attachmentId, signal }) {
      const url = `${API}/messages/${messageId}/attachments/${attachmentId}`;
      return gmailFetch(
        url,
        { headers: auth },
        {
          parse(u) {
            const raw = u as { data?: string };
            if (typeof raw.data !== "string") {
              throw new AppError(
                ERROR_IDS.GMAIL_API_EXHAUSTED,
                "attachment body missing data field",
                { body: u },
              );
            }
            return { dataBase64: raw.data };
          },
        },
        signal,
      );
    },

    listMessages({ q, pageToken, includeSpamTrash, signal }) {
      const p = new URLSearchParams();
      if (q !== undefined) p.set("q", q);
      if (pageToken !== undefined) p.set("pageToken", pageToken);
      if (includeSpamTrash === true) p.set("includeSpamTrash", "true");
      const qs = p.toString();
      return gmailFetch(
        `${API}/messages${qs.length > 0 ? `?${qs}` : ""}`,
        { headers: auth },
        messageListSchema,
        signal,
      );
    },

    async getProfile({ signal }) {
      const r = await gmailFetch(`${API}/profile`, { headers: auth }, gmailProfileSchema, signal);
      if (!r.ok) return r;
      return ok({ historyId: r.value.historyId });
    },

    trashThread({ threadId, signal }) {
      return gmailFetch(
        `${API}/threads/${threadId}/trash`,
        { method: "POST", headers: auth },
        {
          parse(u) {
            const raw = u as { id?: string };
            return { id: typeof raw.id === "string" ? raw.id : threadId };
          },
        },
        signal,
      );
    },
  };
}
