import { once } from "node:events";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, test } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import { createFrontDoor } from "./frontDoor";
import {
  cleanups,
  echoApp,
  frontDoorTo,
  listen,
  rawExchange,
  request,
  UPGRADE,
  unusedPort,
} from "./frontDoorTestkit";

describe("pages and API", () => {
  test("reach the app with the visitor's host, address and protocol unchanged", async () => {
    const door = await frontDoorTo({ app: await echoApp() });
    const { text } = await request(
      `http://${door}/deals?x=1`,
      {
        method: "POST",
        headers: {
          host: "crm.example.com",
          "x-forwarded-for": "203.0.113.7, 198.51.100.2",
          "x-forwarded-proto": "https",
        },
      },
      "hello",
    );
    expect(JSON.parse(text)).toMatchObject({
      method: "POST",
      url: "/deals?x=1",
      body: "hello",
      headers: {
        host: "crm.example.com",
        "x-forwarded-for": "203.0.113.7, 198.51.100.2",
        "x-forwarded-proto": "https",
      },
    });
  });

  test("carry the caller's own address when no platform proxy added one", async () => {
    const door = await frontDoorTo({ app: await echoApp() });
    const { text } = await request(`http://${door}/`);
    expect(JSON.parse(text)).toMatchObject({ headers: { "x-forwarded-for": "127.0.0.1" } });
  });

  test("keep every cookie the app sets", async () => {
    const app = await listen(
      http.createServer((_req, res) => {
        res.writeHead(302, { location: "/login", "set-cookie": ["a=1", "b=2"] }).end();
      }),
    );
    const { res } = await request(`http://${await frontDoorTo({ app })}/`);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("/login");
    expect(res.headers["set-cookie"]).toEqual(["a=1", "b=2"]);
  });

  test("stream: the first part arrives before the app has finished", async () => {
    let finish = () => {};
    const app = await listen(
      http.createServer((_req, res) => {
        res.write("first");
        finish = () => res.end("second");
      }),
    );
    const req = http.get(`http://${await frontDoorTo({ app })}/`);
    const [res] = (await once(req, "response")) as [http.IncomingMessage];
    const [chunk] = (await once(res, "data")) as [Buffer];
    expect(chunk.toString()).toBe("first");
    finish();
    const [rest] = (await once(res, "data")) as [Buffer];
    expect(rest.toString()).toBe("second");
  });

  test("answer 503 until the app listens, then work", async () => {
    const appPort = await unusedPort();
    const door = await frontDoorTo({ app: appPort });
    const early = await request(`http://${door}/api/health`);
    expect(early.res.statusCode).toBe(503);
    expect(early.res.headers["retry-after"]).toBe("5");

    await listen(
      http.createServer((_req, res) => res.end("ok")),
      appPort,
    );
    expect((await request(`http://${door}/api/health`)).text).toBe("ok");
  });

  test("still answer when a proxy offers to switch to HTTP/2", async () => {
    const door = await frontDoorTo({ app: await echoApp() });
    const { text } = await request(`http://${door}/deals`, {
      headers: { connection: "Upgrade", upgrade: "h2c" },
    });
    expect(JSON.parse(text)).toMatchObject({ url: "/deals" });
  });

  test("a visitor who leaves mid-answer frees the app and breaks nothing", async () => {
    let released: () => void = () => {};
    const appSawItClose = new Promise<void>((resolve) => {
      released = resolve;
    });
    const app = await listen(
      http.createServer((req, res) => {
        if (req.url !== "/slow") {
          res.end("ok");
          return;
        }
        res.on("close", released);
        res.write("partial");
      }),
    );
    const door = await frontDoorTo({ app });
    const req = http.get(`http://${door}/slow`);
    req.on("error", () => {});
    const [res] = (await once(req, "response")) as [http.IncomingMessage];
    res.on("error", () => {});
    req.destroy();
    await appSawItClose;
    expect((await request(`http://${door}/`)).text).toBe("ok");
  });

  test("an app that dies mid-answer cuts the answer short instead of ending it cleanly", async () => {
    const app = await listen(
      http.createServer((_req, res) => {
        res.write("partial", () => res.destroy());
      }),
    );
    const req = http.get(`http://${await frontDoorTo({ app })}/`);
    const [res] = (await once(req, "response")) as [http.IncomingMessage];
    res.resume();
    const [error] = (await once(res, "error")) as [Error];
    expect(error.message).toBe("aborted");
  });
});

describe("realtime", () => {
  test("/_ws reaches the WebSocket server with its ticket, both ways", async () => {
    const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    await once(wss, "listening");
    cleanups.push(() => {
      for (const client of wss.clients) client.terminate();
      wss.close();
    });
    wss.on("connection", (socket, req) => {
      socket.send(`hello ${req.url}`);
      socket.on("message", (data: Buffer) => socket.send(`echo ${data.toString()}`));
    });
    const door = await frontDoorTo({ ws: (wss.address() as AddressInfo).port });

    const client = new WebSocket(`ws://${door}/_ws?ticket=abc`);
    const [hello] = (await once(client, "message")) as [Buffer];
    expect(hello.toString()).toBe("hello /_ws?ticket=abc");
    client.send("ping");
    const [echo] = (await once(client, "message")) as [Buffer];
    expect(echo.toString()).toBe("echo ping");
    client.close();
    await once(client, "close");
  });

  test("a refused connection closes the socket and pages keep working", async () => {
    const door = await frontDoorTo({ app: await echoApp() });
    const client = new WebSocket(`ws://${door}/_ws`);
    const [error] = (await once(client, "error")) as [Error];
    expect(error.message).toContain("503");
    expect((await request(`http://${door}/`)).res.statusCode).toBe(200);
  });

  test("a server that answers without upgrading passes its answer on", async () => {
    const ws = await listen(http.createServer((_req, res) => res.writeHead(426).end()));
    const client = new WebSocket(`ws://${await frontDoorTo({ ws })}/_ws`);
    const [error] = (await once(client, "error")) as [Error];
    expect(error.message).toContain("426");
  });

  test("a refused visitor who never hangs up is hung up on", async () => {
    const door = createFrontDoor({ app: await unusedPort(), ws: await unusedPort() });
    const address = `127.0.0.1:${await listen(door)}`;
    await rawExchange(address, ["GET /_ws HTTP/1.1", "Host: x", ...UPGRADE]);
    const open = () =>
      new Promise((resolve) => {
        door.getConnections((_error, count) => resolve(count));
      });
    await expect.poll(open).toBe(0);
  });

  test("a refusal keeps its explanation", async () => {
    const ws = await listen(
      http.createServer((_req, res) => {
        res.writeHead(400, { "content-type": "text/plain" });
        res.write("bad ");
        res.end("handshake");
      }),
    );
    const answer = await rawExchange(await frontDoorTo({ ws }), [
      "GET /_ws HTTP/1.1",
      "Host: x",
      ...UPGRADE,
    ]);
    expect(answer).toMatch(/^HTTP\/1\.1 400 /);
    expect(answer).not.toMatch(/transfer-encoding/i);
    expect(answer).toMatch(/\r\n\r\nbad handshake$/);
  });
});
