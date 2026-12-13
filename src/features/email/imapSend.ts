import nodemailer, { type SendMailOptions, type Transporter } from "nodemailer";
import { IMAP_SEND_TIMEOUT_MS } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import { buildMime, stripBccHeader } from "./mime";
import { bareMessageId } from "./provider/imapParse";
import type { OutboundMessage } from "./provider/types";
import { bodySnippet } from "./snippetText";

export type SmtpFailureKind = "rejected" | "retry_later" | "unknown";

export interface SmtpFailure {
  kind: SmtpFailureKind;
  error: AppError;
}

interface Coded {
  code?: unknown;
  responseCode?: unknown;
}

function coded(e: unknown): Coded {
  return typeof e === "object" && e !== null ? e : {};
}

function responseCode(e: unknown): number | null {
  const raw = coded(e).responseCode;
  return typeof raw === "number" ? raw : null;
}

export function classifySmtpFailure(e: unknown): SmtpFailure {
  const code = responseCode(e);
  if (code !== null && code >= 500 && code < 600) {
    return {
      kind: "rejected",
      error: new AppError(ERROR_IDS.IMAP_SEND_REJECTED, "smtp rejected the message", { code }),
    };
  }
  if (code !== null && code >= 400 && code < 500) {
    return {
      kind: "retry_later",
      error: new AppError(ERROR_IDS.IMAP_SEND_UNKNOWN, "smtp asked to retry later", { code }),
    };
  }
  return {
    kind: "unknown",
    error: new AppError(ERROR_IDS.IMAP_SEND_UNKNOWN, "smtp outcome unknown", {
      code: coded(e).code,
    }),
  };
}

const RETRYABLE_TRANSPORT_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "ECONNRESET",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
]);

export function smtpRetryLater(e: unknown): boolean {
  return RETRYABLE_TRANSPORT_CODES.has(String(coded(e).code));
}

export interface ImapOutbound {
  raw: Buffer;
  messageId: string;
  threadId: string;
  snippet: string | null;
}

function headerReferences(message: OutboundMessage): string | undefined {
  return message.references;
}

export function buildImapOutbound(message: OutboundMessage): ImapOutbound {
  const raw = buildMime({
    from: message.from,
    to: message.to,
    cc: message.cc,
    bcc: message.bcc,
    subject: message.subject,
    html: message.html ?? "",
    text: message.text ?? undefined,
    messageId: message.messageIdHeader,
    inReplyTo: message.inReplyTo,
    references: headerReferences(message),
    attachments: message.attachments.length > 0 ? message.attachments : undefined,
  });
  const messageId = bareMessageId(message.messageIdHeader);
  const root = message.references?.trim().split(/\s+/)[0];
  const threadId =
    root === undefined || root === ""
      ? bareMessageId(message.inReplyTo) || messageId
      : bareMessageId(root);
  return {
    raw: Buffer.from(raw, "utf8"),
    messageId,
    threadId,
    snippet: bodySnippet(message.html ?? message.text ?? null),
  };
}

export interface SmtpEndpoint {
  host: string;
  port: number;
  secure: boolean;
  allowSelfSigned: boolean;
  username: string;
  password: string;
}

export interface SmtpSendResult {
  rejectedRecipients: string[];
}

export type SmtpSendFn = (
  endpoint: SmtpEndpoint,
  envelope: { from: string; to: string[] },
  raw: Buffer,
  signal: AbortSignal,
) => Promise<Result<SmtpSendResult, AppError>>;

export type SmtpTransport = Pick<Transporter, "sendMail" | "close">;

export type SmtpTransportFactory = (endpoint: SmtpEndpoint) => SmtpTransport;

export function smtpTransportOptions(endpoint: SmtpEndpoint) {
  return {
    host: endpoint.host,
    port: endpoint.port,
    secure: endpoint.secure,
    requireTLS: endpoint.secure ? undefined : true,
    auth: { user: endpoint.username, pass: endpoint.password },
    tls: endpoint.allowSelfSigned ? { rejectUnauthorized: false } : undefined,
    connectionTimeout: IMAP_SEND_TIMEOUT_MS,
    greetingTimeout: IMAP_SEND_TIMEOUT_MS,
    socketTimeout: IMAP_SEND_TIMEOUT_MS,
  };
}

function transportFor(endpoint: SmtpEndpoint): Transporter {
  return nodemailer.createTransport(smtpTransportOptions(endpoint));
}

function addressList(info: unknown, field: "accepted" | "rejected"): string[] {
  if (typeof info !== "object" || info === null) return [];
  const value = (info as Record<string, unknown>)[field];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function makeSmtpSender(transportForEndpoint: SmtpTransportFactory): SmtpSendFn {
  return async (endpoint, envelope, raw, signal) => {
    const transport = transportForEndpoint(endpoint);
    const onAbort = () => {
      transport.close();
    };
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      const mail: SendMailOptions = {
        envelope: { from: envelope.from, to: envelope.to },
        raw: stripBccHeader(raw),
        signal,
      };
      const info = await transport.sendMail(mail);
      signal.throwIfAborted();
      const rejected = addressList(info, "rejected");
      if (rejected.length > 0 && addressList(info, "accepted").length === 0) {
        return err(
          new AppError(ERROR_IDS.IMAP_SEND_REJECTED, "smtp rejected the message", {
            rejected,
          }),
        );
      }
      return ok({ rejectedRecipients: rejected });
    } catch (e) {
      if (signal.aborted) throw e;
      const failure = classifySmtpFailure(e);
      return err(failure.error);
    } finally {
      signal.removeEventListener("abort", onAbort);
      transport.close();
    }
  };
}

export const sendViaSmtp: SmtpSendFn = makeSmtpSender(transportFor);
