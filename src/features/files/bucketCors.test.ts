import { once } from "node:events";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { S3Client } from "@aws-sdk/client-s3";
import { afterEach, describe, expect, test, vi } from "vitest";
import { allowBrowserUploads } from "./bucketCors";

const servers: http.Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

interface Seen {
  method: string | undefined;
  url: string | undefined;
  body: string;
}

type Answer = number | "hang";

async function fakeStorage(
  putAnswers: Answer[],
  existing: { status: number; body: string } = {
    status: 404,
    body: "<Error><Code>NoSuchCORSConfiguration</Code></Error>",
  },
): Promise<{ client: S3Client; puts: Seen[] }> {
  const puts: Seen[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += String(chunk);
    });
    req.on("end", () => {
      if (req.method === "GET") {
        res.writeHead(existing.status, { connection: "close" }).end(existing.body);
        return;
      }
      puts.push({ method: req.method, url: req.url, body });
      const answer = putAnswers[puts.length - 1] ?? 200;
      if (answer !== "hang") res.writeHead(answer, { connection: "close" }).end();
    });
  });
  servers.push(server.listen(0, "127.0.0.1"));
  await once(server, "listening");
  const client = new S3Client({
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    region: "auto",
    forcePathStyle: true,
    maxAttempts: 1,
    credentials: { accessKeyId: "x", secretAccessKey: "x" },
  });
  return { client, puts };
}

const opts = {
  bucket: "files",
  origin: "https://crm.example.com",
  quickAttempts: 3,
  quickDelayMs: 1,
  slowDelayMs: 2,
  attemptTimeoutMs: 5_000,
};

function corsXml(origin: string): string {
  return `<CORSConfiguration><CORSRule><AllowedOrigin>${origin}</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedMethod>POST</AllowedMethod><AllowedHeader>*</AllowedHeader></CORSRule></CORSConfiguration>`;
}

const running = () => new AbortController().signal;

describe("allowBrowserUploads", () => {
  test("lets the CRM's own address read and upload, as the Compose setup does", async () => {
    const { client, puts } = await fakeStorage([200]);
    await allowBrowserUploads(client, opts, vi.fn(), running());
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({
      method: "PUT",
      url: expect.stringMatching(/^\/files\/?\?cors=?$/),
    });
    for (const part of [
      "<AllowedOrigin>https://crm.example.com</AllowedOrigin>",
      "<AllowedMethod>GET</AllowedMethod>",
      "<AllowedMethod>HEAD</AllowedMethod>",
      "<AllowedMethod>POST</AllowedMethod>",
      "<AllowedHeader>*</AllowedHeader>",
      "<ExposeHeader>ETag</ExposeHeader>",
      "<MaxAgeSeconds>3600</MaxAgeSeconds>",
    ]) {
      expect(puts[0]?.body).toContain(part);
    }
  });

  test("keeps the rules the bucket's owner already set", async () => {
    const { client, puts } = await fakeStorage([200], {
      status: 200,
      body: corsXml("https://other.example.com"),
    });
    await allowBrowserUploads(client, opts, vi.fn(), running());
    expect(puts[0]?.body).toContain("https://other.example.com");
    expect(puts[0]?.body).toContain("https://crm.example.com");
  });

  test("changes nothing when its rule is already there", async () => {
    const { client, puts } = await fakeStorage([], { status: 200, body: corsXml(opts.origin) });
    await allowBrowserUploads(client, opts, vi.fn(), running());
    expect(puts).toHaveLength(0);
  });

  test("reports the trouble once after the quick attempts, then keeps trying until it works", async () => {
    const { client, puts } = await fakeStorage([503, 503, 503, 503, 503, 200]);
    const report = vi.fn();
    await allowBrowserUploads(client, opts, report, running());
    expect(puts).toHaveLength(6);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.stringMatching(/./));
  });

  test("says nothing when storage was only slow to start", async () => {
    const { client } = await fakeStorage([503, 503, 200]);
    const report = vi.fn();
    await allowBrowserUploads(client, opts, report, running());
    expect(report).not.toHaveBeenCalled();
  });

  test("moves on from an attempt that storage never answers", async () => {
    const { client, puts } = await fakeStorage(["hang", 200]);
    await allowBrowserUploads(client, { ...opts, attemptTimeoutMs: 100 }, vi.fn(), running());
    expect(puts).toHaveLength(2);
  });

  test("stops waiting when the container is told to stop", async () => {
    const { client, puts } = await fakeStorage([503, 503]);
    const stop = new AbortController();
    const pending = allowBrowserUploads(
      client,
      { ...opts, quickDelayMs: 60_000 },
      vi.fn(),
      stop.signal,
    );
    await expect.poll(() => puts.length).toBe(1);
    stop.abort();
    await expect(pending).rejects.toThrow(/abort/i);
  });
});
