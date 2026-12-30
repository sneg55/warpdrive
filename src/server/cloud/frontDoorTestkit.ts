import { once } from "node:events";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { afterEach } from "vitest";
import { createFrontDoor } from "./frontDoor";

export const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

export async function listen(server: net.Server, port = 0): Promise<number> {
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => {
    if (server instanceof http.Server) server.closeAllConnections();
    server.close();
  });
  return (server.address() as AddressInfo).port;
}

export async function unusedPort(): Promise<number> {
  const probe = http.createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, "close");
  return port;
}

export async function frontDoorTo(options: {
  app?: number;
  ws?: number;
  visitorHeader?: string;
}): Promise<string> {
  const door = createFrontDoor({
    app: options.app ?? (await unusedPort()),
    ws: options.ws ?? (await unusedPort()),
    visitorHeader: options.visitorHeader,
  });
  return `127.0.0.1:${await listen(door)}`;
}

export function request(
  url: string,
  options: http.RequestOptions = {},
  body?: string,
): Promise<{ res: http.IncomingMessage; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(url, options, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        text += chunk;
      });
      res.on("end", () => resolve({ res, text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

export async function rawExchange(door: string, lines: string[]): Promise<string> {
  const [host = "", port = ""] = door.split(":");
  const socket = net.connect({ host, port: Number(port), allowHalfOpen: true });
  cleanups.push(() => socket.destroy());
  let received = "";
  socket.on("data", (chunk) => {
    received += chunk.toString();
  });
  socket.write(`${lines.join("\r\n")}\r\n\r\n`);
  await once(socket, "end");
  return received;
}

export const UPGRADE = ["Connection: Upgrade", "Upgrade: websocket", "Sec-WebSocket-Version: 13"];

export async function echoApp(): Promise<number> {
  return listen(
    http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => {
        body += String(chunk);
      });
      req.on("end", () => {
        res.end(JSON.stringify({ method: req.method, url: req.url, headers: req.headers, body }));
      });
    }),
  );
}
