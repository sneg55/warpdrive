import http from "node:http";
import net from "node:net";
import { describe, expect, test } from "vitest";
import { echoApp, frontDoorTo, listen, rawExchange, request, UPGRADE } from "./frontDoorTestkit";

describe("hostile or unusual requests", () => {
  test("a Trailer header does not take the server down, on a page or on realtime", async () => {
    const door = await frontDoorTo({ app: await echoApp() });
    const page = ["GET /login HTTP/1.1", "Host: x", "Trailer: X", "Connection: close"];
    expect(await rawExchange(door, page)).toMatch(/^HTTP\/1\.1 200 /);
    await rawExchange(door, ["GET /_ws HTTP/1.1", "Host: x", "Trailer: X", ...UPGRADE]);
    expect((await request(`http://${door}/`)).res.statusCode).toBe(200);
  });

  test("an answer with a Trailer header and a fixed length still arrives", async () => {
    const app = await listen(
      net.createServer((socket) => {
        socket.on("error", () => {});
        socket.once("data", () => {
          socket.end("HTTP/1.1 200 OK\r\nTrailer: X\r\nContent-Length: 2\r\n\r\nok");
        });
      }),
    );
    expect((await request(`http://${await frontDoorTo({ app })}/`)).text).toBe("ok");
  });

  test("an answer that cannot be passed on becomes a 502", async () => {
    const app = await listen(
      net.createServer((socket) => {
        socket.on("error", () => {});
        socket.once("data", () => {
          socket.end("HTTP/1.1 099 Odd\r\nContent-Length: 0\r\n\r\n");
        });
      }),
    );
    const { res } = await request(`http://${await frontDoorTo({ app })}/`);
    expect(res.statusCode).toBe(502);
  });

  test("an old HTTP/1.0 client gets the plain body, without chunk markers", async () => {
    const app = await listen(
      http.createServer((_req, res) => {
        res.write("one ");
        res.end("two");
      }),
    );
    const answer = await rawExchange(await frontDoorTo({ app }), ["GET / HTTP/1.0", "Host: x"]);
    expect(answer).not.toMatch(/transfer-encoding/i);
    expect(answer).toMatch(/\r\n\r\none two$/);
  });

  test("a 503 closes the connection, so a half-sent upload cannot block the next request", async () => {
    const door = await frontDoorTo({});
    const answer = await rawExchange(door, ["POST / HTTP/1.1", "Host: x", "Content-Length: 99"]);
    expect(answer).toMatch(/^HTTP\/1\.1 503 /);
  });
});
