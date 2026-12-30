import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const render = read("./render.yaml");
const fly = read("./fly.toml");
const dokployCompose = read("./contrib/dokploy/docker-compose.yml");
const dokployTemplate = read("./contrib/dokploy/template.toml");
const dokployMeta = JSON.parse(read("./contrib/dokploy/meta.json")) as { version: string };
const garageStart = read("./contrib/render/garage/start.sh");
const garageImage = read("./contrib/render/garage/Dockerfile");

const START = "node dist/cloud.mjs";
const SECRETS = ["WS_TICKET_SECRET", "TOKEN_ENCRYPTION_KEY", "OAUTH_SIGNING_KEY"];
const SIGN_IN = [
  "GOOGLE_OAUTH_CLIENT_ID",
  "GOOGLE_OAUTH_CLIENT_SECRET",
  "GOOGLE_WORKSPACE_DOMAIN",
  "OIDC_ISSUER_URL",
  "OIDC_CLIENT_ID",
  "OIDC_CLIENT_SECRET",
  "OIDC_ALLOWED_GROUPS",
];

function renderVar(name: string): string {
  const [, found] = new RegExp(`- key: ${name}\\n((?: {8,}.*\\n)+)`).exec(render) ?? [];
  expect(found, `render.yaml has no ${name}`).toBeDefined();
  return found ?? "";
}

describe("every platform file", () => {
  it.each([
    ["render.yaml", render],
    ["fly.toml", fly],
    ["dokploy", dokployCompose],
  ])("%s runs the published image with the one-container start", (_name, text) => {
    expect(text).toContain("ghcr.io/sneg55/warpdrive:");
    expect(text).toContain(START);
    expect(text).toContain("/api/health");
  });
});

describe("Render", () => {
  it("lets Render make each secret, so none is shared between installs", () => {
    for (const name of SECRETS) expect(renderVar(name)).toContain("generateValue: true");
  });

  it("asks for the admin and the sign-in provider", () => {
    for (const name of ["SEED_ADMIN_EMAIL", ...SIGN_IN]) {
      expect(renderVar(name)).toContain("sync: false");
    }
  });

  it("does not redeploy other people's instances when we push", () => {
    expect(render.match(/^ {4}autoDeployTrigger: "off"$/gm)).toHaveLength(2);
  });

  it("gives the app more memory than it needs when idle", () => {
    expect(render).toMatch(/name: warpdrive\n[\s\S]*?plan: 1c-2g/);
  });

  it("keeps Postgres off the public internet", () => {
    expect(render).toMatch(/^databases:[\s\S]*ipAllowList: \[\]/m);
  });

  it("uses the same storage key on both sides", () => {
    expect(renderVar("S3_SECRET_KEY")).toContain("envVarKey: GARAGE_DEFAULT_SECRET_KEY");
    expect(renderVar("S3_ENDPOINT")).toContain("envVarKey: RENDER_EXTERNAL_URL");
    const [, id] = /value: (\S+)/.exec(renderVar("GARAGE_DEFAULT_ACCESS_KEY")) ?? [];
    expect(renderVar("S3_ACCESS_KEY")).toContain(`value: ${id}\n`);
  });

  it("reaches storage privately, because Render's public edge drops the file size uploads are checked against", () => {
    expect(renderVar("S3_SERVER_HOSTPORT")).toContain("name: warpdrive-files");
    expect(renderVar("S3_SERVER_HOSTPORT")).toContain("property: hostport");
  });

  it("keeps files on a disk that survives a deploy", () => {
    const [, mount] = /mountPath: (\S+)/.exec(render) ?? [];
    expect(garageStart).toContain(`data_dir = "${mount}/data"`);
    expect(garageStart).toContain(`metadata_dir = "${mount}/meta"`);
  });

  it("runs the same Garage release as the Compose setup", () => {
    const [, version] = /dxflrs\/garage:(\S+)/.exec(read("./docker-compose.yml")) ?? [];
    expect(garageImage).toContain(`dxflrs/garage:${version}`);
    expect(dokployCompose).toContain(`dxflrs/garage:${version}`);
  });
});

describe("Fly.io", () => {
  it("never puts the machine to sleep, because mail syncs in the background", () => {
    expect(fly).toMatch(/^ {2}auto_stop_machines = "off"$/m);
    expect(fly).toMatch(/^ {2}min_machines_running = 1$/m);
  });

  it("waits longer for a stop than the processes inside are given", () => {
    const [, seconds] = /^kill_timeout = (\d+)$/m.exec(fly) ?? [];
    const [, graceMs] = /STOP_GRACE_MS = ([\d_]+)/.exec(read("./src/entrypoints/cloud.ts")) ?? [];
    expect(Number(seconds) * 1000).toBeGreaterThan(Number(graceMs?.replaceAll("_", "")));
  });

  it("gives the machine 1 GB", () => {
    expect(fly).toMatch(/^ {2}memory = "1gb"$/m);
  });
});

describe("Dokploy", () => {
  it("generates every secret for each install", () => {
    for (const name of [...SECRETS, "POSTGRES_PASSWORD", "GARAGE_RPC_SECRET", "S3_SECRET_KEY"]) {
      expect(dokployTemplate).toMatch(new RegExp(`^${name} = "\\$\\{\\w+\\}"$`, "m"));
    }
  });

  it("passes every setting the template defines to a container", () => {
    const [, env = ""] = dokployTemplate.split("[config.env]");
    const names = [...env.matchAll(/^([A-Z_0-9]+) = /gm)].map(([, name]) => name ?? "");
    expect(names).toEqual(expect.arrayContaining(["SEED_ADMIN_EMAIL", ...SIGN_IN]));
    for (const name of names) expect(dokployCompose).toContain(`\${${name}`);
  });

  it("names the image release it was tested with", () => {
    expect(dokployCompose).toContain(`ghcr.io/sneg55/warpdrive:${dokployMeta.version}`);
  });
});
