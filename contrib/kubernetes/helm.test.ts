import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CHART_DIR = fileURLToPath(new URL(".", import.meta.url));
const read = (rel: string): string => readFileSync(path.join(CHART_DIR, rel), "utf8");

const DEFAULT_TAG = "8db3164-3136389256";
const IMAGE = `registry.gitlab.com/simevo/warpdrive:${DEFAULT_TAG}`;

const TEMPLATES = [
  "_helpers.tpl",
  "s3-configmap.yaml",
  "warpdrive-configmap.yaml",
  "database-cluster.yaml",
  "app-deployment.yaml",
  "worker-deployment.yaml",
  "ws-deployment.yaml",
  "app-service.yaml",
  "ws-service.yaml",
  "ingress.yaml",
] as const;

const KUSTOMIZE_FILES = [
  "kustomization.yaml",
  "configmap/s3.yaml",
  "configmap/warpdrive.yaml",
  "database-cluster.yaml",
  "deployment/app.yaml",
  "deployment/worker.yaml",
  "deployment/ws.yaml",
  "job/migrate.yaml",
  "service/app.yaml",
  "service/ws.yaml",
  "ingress.yaml",
] as const;

function findHelm(): string | null {
  const candidates = [
    path.join(homedir(), ".local", "bin", "helm"),
    "/usr/local/bin/helm",
    "/usr/bin/helm",
  ];
  for (const c of candidates) {
    if (existsSync(c) && spawnSync(c, ["version"], { encoding: "utf8" }).status === 0) return c;
  }
  if (spawnSync("helm", ["version"], { encoding: "utf8" }).status === 0) return "helm";
  return null;
}

const HELM = findHelm();

function render(args: string[] = []): string {
  if (HELM === null) throw new Error("helm is not available");
  const r = spawnSync(HELM, ["template", "warpdrive", CHART_DIR, "--namespace", "crm", ...args], {
    encoding: "utf8",
  });
  if (r.status !== 0) throw new Error(`helm template failed\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}

function documents(rendered: string): string[] {
  const docs: string[] = [];
  let current: string[] = [];
  for (const line of rendered.split("\n")) {
    if (line === "---") {
      if (current.length > 0) docs.push(current.join("\n"));
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) docs.push(current.join("\n"));
  return docs.filter((d) => d.trim().length > 0);
}

const kindOf = (doc: string): string | undefined => doc.match(/^kind: (.+)$/m)?.[1];
const nameOf = (doc: string): string | undefined => doc.match(/^metadata:\n {2}name: (.+)$/m)?.[1];
const resource = (rendered: string, kind: string, name: string): string | undefined =>
  documents(rendered).find((d) => kindOf(d) === kind && nameOf(d) === name);
const initContainersOf = (deployment: string): string =>
  deployment.match(/initContainers:.*?(?=\n {6}containers:)/s)?.[0] ?? "";

describe("helm chart structure", () => {
  it("declares an application chart named warpdrive", () => {
    const chart = read("Chart.yaml");
    expect(chart).toMatch(/^apiVersion: v2$/m);
    expect(chart).toMatch(/^name: warpdrive$/m);
    expect(chart).toMatch(/^type: application$/m);
  });

  it("ships values and every template file", () => {
    expect(existsSync(path.join(CHART_DIR, "values.yaml"))).toBe(true);
    for (const t of TEMPLATES) {
      expect(existsSync(path.join(CHART_DIR, "templates", t)), t).toBe(true);
    }
  });

  it("replaces the kustomize layout and the split db chart", () => {
    for (const gone of KUSTOMIZE_FILES) {
      expect(existsSync(path.join(CHART_DIR, gone)), gone).toBe(false);
    }
    expect(existsSync(path.join(CHART_DIR, "db"))).toBe(false);
  });

  it("keeps the out-of-band application secret example and ignores the real one", () => {
    expect(existsSync(path.join(CHART_DIR, "secrets", "application.example.yaml"))).toBe(true);
    expect(existsSync(path.join(CHART_DIR, "secrets", "application.yaml"))).toBe(false);
    expect(read(".gitignore")).toContain("secrets/application.yaml");
  });
});

describe.skipIf(HELM === null)("helm template rendering", () => {
  const rendered = render();

  it("renders every workload, service, configmap, cluster and ingress", () => {
    expect(resource(rendered, "Deployment", "app")).toBeDefined();
    expect(resource(rendered, "Deployment", "worker")).toBeDefined();
    expect(resource(rendered, "Deployment", "ws")).toBeDefined();
    expect(resource(rendered, "Service", "app")).toBeDefined();
    expect(resource(rendered, "Service", "ws")).toBeDefined();
    expect(resource(rendered, "ConfigMap", "warpdrive")).toBeDefined();
    expect(resource(rendered, "ConfigMap", "s3")).toBeDefined();
    expect(resource(rendered, "Cluster", "database")).toBeDefined();
    expect(resource(rendered, "Ingress", "crm")).toBeDefined();
  });

  it("renders the cloudnativepg cluster with the requested storage", () => {
    const db = resource(rendered, "Cluster", "database") ?? "";
    expect(db).toContain("instances: 1");
    expect(db).toContain("size: 5Gi");
  });

  it("sets the storage class only when configured", () => {
    expect(resource(rendered, "Cluster", "database") ?? "").not.toContain("storageClass");
    const withSc = render(["--set", "postgres.storageClass=ceph-block-2"]);
    expect(resource(withSc, "Cluster", "database") ?? "").toContain("storageClass: ceph-block-2");
  });

  it("omits the cluster when postgres is disabled", () => {
    const none = render(["--set", "postgres.enabled=false"]);
    expect(documents(none).some((d) => kindOf(d) === "Cluster")).toBe(false);
  });

  it("renders no job and no helm hook anywhere", () => {
    expect(documents(rendered).some((d) => kindOf(d) === "Job")).toBe(false);
    expect(rendered).not.toContain("helm.sh/hook");
  });

  it("gates every workload behind wait-for-db and migrate init containers", () => {
    for (const name of ["app", "worker", "ws"]) {
      const init = initContainersOf(resource(rendered, "Deployment", name) ?? "");
      expect(init, `initContainers of ${name}`).toContain("name: wait-for-db");
      expect(init, `initContainers of ${name}`).toContain("name: migrate");
      expect(init, `initContainers of ${name}`).toContain("pg_isready");
      expect(init, `initContainers of ${name}`).toContain("dist/migrate.mjs");
      expect(init, `initContainers of ${name}`).toContain(`image: ${IMAGE}`);
    }
  });

  it("reads the wait endpoint from the database-app secret with an explicit user", () => {
    for (const name of ["app", "worker", "ws"]) {
      const init = initContainersOf(resource(rendered, "Deployment", name) ?? "");
      expect(init, `initContainers of ${name}`).toContain(
        'pg_isready -q -h "$POSTGRES_HOST" -p "$POSTGRES_PORT" -d "$POSTGRES_DB" -U "$POSTGRES_USER" -t 2',
      );
      expect(init, `initContainers of ${name}`).toContain("name: database-app");
      expect(init, `initContainers of ${name}`).toContain("key: host");
      expect(init, `initContainers of ${name}`).toContain("key: port");
      expect(init, `initContainers of ${name}`).toContain("key: user");
      expect(init, `initContainers of ${name}`).not.toContain("-cnpg-primary");
    }
  });

  it("runs the migrate init container with the full release environment", () => {
    for (const name of ["app", "worker", "ws"]) {
      const init = initContainersOf(resource(rendered, "Deployment", name) ?? "");
      const migrate = init.match(/- name: migrate[\s\S]*$/)?.[0] ?? "";
      expect(migrate, `migrate init of ${name}`).toContain("command:");
      expect(migrate, `migrate init of ${name}`).toContain("- node");
      expect(migrate, `migrate init of ${name}`).toContain("configMapRef:");
      expect(migrate, `migrate init of ${name}`).toContain("name: application");
      expect(migrate, `migrate init of ${name}`).toContain("name: warpdrive");
    }
  });

  it("runs next start on the app with health probes and the composed database url", () => {
    const app = resource(rendered, "Deployment", "app") ?? "";
    expect(app).toContain(`image: ${IMAGE}`);
    expect(app).toContain("node_modules/.bin/next");
    expect(app).toContain("path: /api/health");
    expect(app).toContain(
      "postgres://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@$(POSTGRES_HOST):$(POSTGRES_PORT)/$(POSTGRES_DB)",
    );
    expect(app).toContain("name: database-app");
    expect(app).toContain("configMapRef:");
    expect(app).toContain("secretRef:");
  });

  it("runs the worker and ws entrypoints on their ports", () => {
    expect(resource(rendered, "Deployment", "worker") ?? "").toContain("dist/worker.mjs");
    const ws = resource(rendered, "Deployment", "ws") ?? "";
    expect(ws).toContain("dist/ws.mjs");
    expect(ws).toContain("containerPort: 8080");
  });

  it("renders the runtime and s3 configmaps from values", () => {
    const env = resource(rendered, "ConfigMap", "warpdrive") ?? "";
    expect(env).toContain('BASE_URL: "https://crm.example.com"');
    expect(env).toContain('SEED_ADMIN_EMAIL: "admin@example.com"');
    const s3 = resource(rendered, "ConfigMap", "s3") ?? "";
    expect(s3).toContain('S3_ENDPOINT: "https://s3.example.com"');
    expect(s3).toContain('S3_BUCKET: "warpdrive"');
  });

  it("routes /_ws to ws and the rest to app on the ingress host", () => {
    const ingress = resource(rendered, "Ingress", "crm") ?? "";
    expect(ingress).toContain("host: crm.example.com");
    expect(ingress).toContain("ingressClassName: traefik");
    expect(ingress).toContain('traefik.ingress.kubernetes.io/router.tls: "true"');
    expect(ingress).toContain('traefik.ingress.kubernetes.io/router.tls.certresolver: "default"');
    expect(ingress).toContain("path: /_ws");
    expect(ingress).toContain("number: 8080");
    expect(ingress).toContain("number: 80");
  });

  it("omits the ingress when disabled", () => {
    const none = render(["--set", "ingress.enabled=false"]);
    expect(documents(none).some((d) => kindOf(d) === "Ingress")).toBe(false);
  });

  it("renders ingress annotations from values", () => {
    const custom = render(["--set-json", 'ingress.annotations={"example.com/team":"crm"}']);
    expect(resource(custom, "Ingress", "crm") ?? "").toContain('example.com/team: "crm"');
  });

  it("places every resource in the release namespace under the app label", () => {
    for (const doc of documents(rendered)) {
      if (kindOf(doc) === undefined) continue;
      expect(doc, kindOf(doc)).toContain("namespace: crm");
    }
    expect(resource(rendered, "Deployment", "app") ?? "").toContain("app: crm");
  });
});
