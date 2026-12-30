import http from "node:http";
import type { Duplex } from "node:stream";
import { WS_PATH } from "@/config/cloudEnv";

const LOOPBACK = "127.0.0.1";
const KEEP_ALIVE_MS = 120_000;
const HEADERS_TIMEOUT_MS = 125_000;
const RETRY_AFTER_SECONDS = "5";
const PER_CONNECTION_HEADERS = ["connection", "keep-alive", "upgrade", "trailer"];
const TRAILER_HEADERS = ["trailer"];
const BODY_FRAMING_HEADERS = ["transfer-encoding"];

function isRealtime(req: http.IncomingMessage): boolean {
  return req.url?.startsWith(WS_PATH) ?? false;
}

function without(rawHeaders: string[], dropped: string[]): string[] {
  return rawHeaders.filter((_, i) => {
    const name = rawHeaders[i - (i % 2)] ?? "";
    return !dropped.includes(name.toLowerCase());
  });
}

function upstreamHeaders(req: http.IncomingMessage, kept: string[]): string[] {
  if (req.headers["x-forwarded-for"] !== undefined) return kept;
  return [...kept, "X-Forwarded-For", req.socket.remoteAddress ?? ""];
}

function rawHead(res: http.IncomingMessage, rawHeaders: string[]): string {
  const lines = [`HTTP/1.1 ${res.statusCode ?? 502} ${res.statusMessage ?? ""}`];
  for (let i = 0; i < rawHeaders.length; i += 2) {
    lines.push(`${rawHeaders[i] ?? ""}: ${rawHeaders[i + 1] ?? ""}`);
  }
  return `${lines.join("\r\n")}\r\n\r\n`;
}

function refuse(res: http.ServerResponse, status: number): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res
    .writeHead(status, {
      "Retry-After": RETRY_AFTER_SECONDS,
      "Cache-Control": "no-store",
      Connection: "close",
    })
    .end();
}

function passOn(
  answer: http.IncomingMessage,
  req: http.IncomingMessage,
  res: http.ServerResponse,
): void {
  const dropped =
    req.httpVersion === "1.0"
      ? [...PER_CONNECTION_HEADERS, ...BODY_FRAMING_HEADERS]
      : PER_CONNECTION_HEADERS;
  answer.on("error", () => res.destroy());
  try {
    res.writeHead(
      answer.statusCode ?? 502,
      answer.statusMessage,
      without(answer.rawHeaders, dropped),
    );
  } catch {
    answer.destroy();
    refuse(res, 502);
    return;
  }
  res.flushHeaders();
  answer.pipe(res);
}

function forwardRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  appPort: number,
): void {
  const upstream = http.request({
    host: LOOPBACK,
    port: appPort,
    method: req.method,
    path: req.url,
    headers: upstreamHeaders(req, without(req.rawHeaders, PER_CONNECTION_HEADERS)),
    agent: false,
  });
  upstream.on("response", (answer) => passOn(answer, req, res));
  upstream.on("error", () => refuse(res, 503));
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}

function hangUpAfter(visitor: Duplex, lastWords: string): void {
  visitor.end(lastWords, () => visitor.destroy());
}

function joinSockets(visitor: Duplex, server: Duplex): void {
  server.on("error", () => visitor.destroy());
  server.on("close", () => visitor.destroy());
  visitor.on("close", () => server.destroy());
  server.pipe(visitor);
  visitor.pipe(server);
}

function forwardUpgrade(
  req: http.IncomingMessage,
  visitor: Duplex,
  head: Buffer,
  wsPort: number,
): void {
  const upstream = http.request({
    host: LOOPBACK,
    port: wsPort,
    method: req.method,
    path: req.url,
    headers: upstreamHeaders(req, without(req.rawHeaders, TRAILER_HEADERS)),
    agent: false,
  });
  upstream.on("upgrade", (answer, server, serverHead) => {
    visitor.write(rawHead(answer, answer.rawHeaders));
    if (serverHead.length > 0) visitor.write(serverHead);
    if (head.length > 0) server.write(head);
    joinSockets(visitor, server);
  });
  upstream.on("response", (answer) => {
    const kept = without(answer.rawHeaders, [...PER_CONNECTION_HEADERS, ...BODY_FRAMING_HEADERS]);
    visitor.write(rawHead(answer, [...kept, "Connection", "close"]));
    visitor.on("finish", () => visitor.destroy());
    answer.pipe(visitor);
  });
  upstream.on("error", () => {
    hangUpAfter(visitor, "HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
  });
  visitor.on("error", () => upstream.destroy());
  visitor.on("close", () => upstream.destroy());
  upstream.end();
}

export function createFrontDoor(ports: { app: number; ws: number }): http.Server {
  const server = http.createServer(
    {
      keepAliveTimeout: KEEP_ALIVE_MS,
      headersTimeout: HEADERS_TIMEOUT_MS,
      shouldUpgradeCallback: isRealtime,
    },
    (req, res) => {
      try {
        forwardRequest(req, res, ports.app);
      } catch {
        refuse(res, 400);
      }
    },
  );
  server.on("upgrade", (req, visitor, head) => {
    try {
      forwardUpgrade(req, visitor, head, ports.ws);
    } catch {
      hangUpAfter(visitor, "HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    }
  });
  return server;
}
