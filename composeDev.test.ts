import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const compose = readFileSync(new URL("./docker-compose.dev.yml", import.meta.url), "utf8");

const dovecotGenerate = readFileSync(
  new URL("./contrib/dovecot/generate.sh", import.meta.url),
  "utf8",
);

const caBundleScript = readFileSync(new URL("./contrib/dev-ca-bundle.sh", import.meta.url), "utf8");

const LONG_RUNNING_SERVICES = ["app", "ws", "worker", "migrate"] as const;
const BUILT_SERVICES = ["app", "ws", "worker", "migrate", "dovecot-seed"] as const;
const WATCHED_ENTRYPOINTS = [
  ["ws", "src/entrypoints/ws.ts"],
  ["worker", "src/entrypoints/worker.ts"],
] as const;

function service(name: string): string {
  const lines = compose.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  if (start === -1) throw new Error(`no such service: ${name}`);
  const body = lines.slice(start + 1);
  const end = body.findIndex((line) => /^ {2}[\w-]+:$/.test(line) || /^\S/.test(line));
  return (end === -1 ? body : body.slice(0, end)).join("\n");
}

describe("docker compose development stack", () => {
  it.each(
    LONG_RUNNING_SERVICES,
  )("%s bind-mounts source and config without hiding the image node_modules", (name) => {
    const body = service(name);
    expect(body).toContain("./src:/app/src");
    expect(body).toContain("./tsconfig.json:/app/tsconfig.json");
    expect(body).toContain("./package.json:/app/package.json");
    expect(body).not.toContain("- .:/app");
    expect(body).not.toContain("dev_node_modules:/app/node_modules");
  });

  it.each(
    LONG_RUNNING_SERVICES,
  )("%s builds the development stage, not the production runtime", (name) => {
    expect(service(name)).toMatch(/^ {6}target: dev$/m);
  });

  it.each(
    BUILT_SERVICES,
  )("%s shares the dev image tag, so the production image is never reused", (name) => {
    expect(service(name)).toMatch(/^ {4}image: warpdrive-dev$/m);
  });

  it("uses the node_modules installed into each dev image instead of installing at runtime", () => {
    expect(compose).not.toContain("dev-deps");
    expect(compose).not.toContain("dev_node_modules");
    expect(compose).not.toMatch(/pnpm"?,?\s*"?install/);
  });

  it("mounts the Next config and static assets needed by next dev", () => {
    const app = service("app");
    expect(app).toContain("./public:/app/public");
    expect(app).toContain("./next.config.ts:/app/next.config.ts");
    expect(app).toContain("./next-env.d.ts:/app/next-env.d.ts");
    expect(app).toContain("./postcss.config.mjs:/app/postcss.config.mjs");
    expect(app).toContain("./components.json:/app/components.json");
    expect(app).toContain("./contrib:/app/contrib");
  });

  it("mounts the migration SQL beside the migrate entrypoint", () => {
    expect(service("migrate")).toContain("./drizzle:/app/drizzle");
    expect(service("migrate")).toContain("./drizzle-extension:/app/drizzle-extension");
  });

  it("runs next dev so edited components hot reload", () => {
    const app = service("app");
    expect(app).toMatch(/node_modules\/\.bin\/next", "dev"/);
    expect(app).toContain("dev_next_cache:/app/.next");
  });

  it.each(WATCHED_ENTRYPOINTS)("%s restarts when its source changes", (name, entrypoint) => {
    expect(service(name)).toContain(`node_modules/.bin/tsx", "watch", "${entrypoint}"`);
  });

  it.each(LONG_RUNNING_SERVICES)("%s runs in development mode", (name) => {
    expect(service(name)).toContain("NODE_ENV: development");
  });
});

describe("oidc development provider", () => {
  it("runs a pinned authelia image so the IdP config matches the container", () => {
    expect(service("authelia")).toMatch(/^ {4}image: authelia\/authelia:4\.39\.28$/m);
  });

  it("generates the certificates and secrets with the same pinned image before authelia starts", () => {
    const init = service("authelia-init");
    expect(init).toMatch(/^ {4}image: authelia\/authelia:4\.39\.28$/m);
    expect(init).toContain('entrypoint: ["/bin/sh", "/init/generate.sh"]');
    expect(init).toContain("./contrib/authelia/generate.sh:/init/generate.sh:ro");
    expect(init).toContain("./contrib/authelia/generated:/generated");
    expect(init).not.toContain("/generated:ro");
    expect(init).toContain('restart: "no"');
  });

  it("mounts the dev-only IdP config and the generated files read-only", () => {
    const authelia = service("authelia");
    expect(authelia).toContain("./contrib/authelia/configuration.yml:/config/configuration.yml:ro");
    expect(authelia).toContain(
      "./contrib/authelia/users_database.yml:/config/users_database.yml:ro",
    );
    expect(authelia).toContain("./contrib/authelia/generated:/config/generated:ro");
    expect(authelia).not.toContain("contrib/authelia/certs");
  });

  it("enables the template filter that reads the secrets from the generated files", () => {
    expect(service("authelia")).toContain("X_AUTHELIA_CONFIG_FILTERS: template");
  });

  it("authelia waits for the generated material to exist", () => {
    expect(service("authelia")).toMatch(
      /authelia-init:\n\s+condition: service_completed_successfully/,
    );
  });

  it("app and worker wait for the CA bundle, which itself waits for both generators", () => {
    for (const name of ["app", "worker"]) {
      expect(service(name)).not.toMatch(/authelia-init:/);
      expect(service(name)).toMatch(
        /ca-bundle-init:\n\s+condition: service_completed_successfully/,
      );
    }
  });

  it("is reachable on the issuer hostname from both the browser and the app container", () => {
    const authelia = service("authelia");
    expect(authelia).toContain('"authelia.localhost"');
    expect(authelia).toMatch(/ports:\s*\n\s+- "9091:9091"/);
  });

  it("gives the app the oidc client id, the allowed group and the issuer", () => {
    const app = service("app");
    expect(app).toContain("OIDC_ISSUER_URL: https://authelia.localhost:9091");
    expect(app).toContain("OIDC_CLIENT_ID: warpdrive");
    expect(app).toContain("OIDC_ALLOWED_GROUPS: warpdrive-users");
  });

  it("reads the oidc client secret from the generated file and commits no plaintext secret", () => {
    expect(service("app")).toContain(
      "OIDC_CLIENT_SECRET_FILE: /app/contrib/authelia/generated/oidc_client_secret",
    );
    expect(compose).not.toMatch(/OIDC_CLIENT_SECRET:/);
  });

  it("trusts the bundled dev CAs so the app can reach the https issuer and the mail server", () => {
    for (const name of ["app", "worker"]) {
      expect(service(name)).toContain("NODE_EXTRA_CA_CERTS: /app/contrib/dev-ca-bundle.pem");
      expect(service(name)).not.toContain("NODE_EXTRA_CA_CERTS: /app/contrib/authelia");
    }
  });

  it("bundles every dev CA that exists into one file node can actually load", () => {
    expect(caBundleScript).toContain('OUT="${' + '1:-/app/contrib/dev-ca-bundle.pem}"');
    expect(caBundleScript).toContain("contrib/authelia/generated/ca.crt");
    expect(caBundleScript).toContain("contrib/dovecot/generated/ca.crt");
    expect(caBundleScript).toMatch(/\[ -s "\$cert" \]/);
  });

  it("builds the bundle after both CA generators, before the app and worker start", () => {
    const init = service("ca-bundle-init");
    expect(init).toMatch(/^ {4}image: docker.io\/alpine:3\.20$/m);
    expect(init).toContain(
      'entrypoint: ["/bin/sh", "/init/dev-ca-bundle.sh", "/contrib/dev-ca-bundle.pem"]',
    );
    expect(init).toContain("./contrib/dev-ca-bundle.sh:/init/dev-ca-bundle.sh:ro");
    expect(init).toContain("./contrib:/contrib");
    expect(init).toContain('restart: "no"');
    expect(init).toMatch(/authelia-init:\n\s+condition: service_completed_successfully/);
    expect(init).toMatch(/dovecot-init:\n\s+condition: service_completed_successfully/);
    for (const name of ["app", "worker"]) {
      expect(service(name)).toMatch(
        /ca-bundle-init:\n\s+condition: service_completed_successfully/,
      );
    }
  });
});

describe("mail development stack", () => {
  it("runs a pinned dovecot image with the shared test credential hash", () => {
    const dovecot = service("dovecot");
    expect(dovecot).toMatch(/^ {4}image: docker.io\/dovecot\/dovecot:2\.4\.5$/m);
    expect(dovecot).toContain(
      'USER_PASSWORD: "{CRYPT}$$6$$wdvltst$$31ECC73CqxrgekL04EW1AqKmVZUFUiH2eSNSXj903RFbtSobTp9sTiUOGrAmEoo.Zx462aGW.JcSmGX/CY5OD1"',
    );
  });

  it("mounts the generated certificate as the documented tls pair and persists the mail", () => {
    const dovecot = service("dovecot");
    expect(dovecot).toContain("./contrib/dovecot/generated:/etc/dovecot/ssl");
    expect(dovecot).toContain("dovecotmail:/srv/mail");
  });

  it("exposes the 2.4 image's IMAPS and STARTTLS ports to the host", () => {
    const dovecot = service("dovecot");
    expect(dovecot).toMatch(/ports:\s*\n\s+- "31993:31993"\n\s+- "31143:31143"/);
  });

  it("seeds inbox, sent and trash before the mail tests run", () => {
    const seed = service("dovecot-seed");
    expect(seed).toContain('command: ["node_modules/.bin/tsx", "scripts/seedDovecot.ts"]');
    expect(seed).toContain("IMAP_TEST_HOST: dovecot");
    expect(seed).toContain('restart: "no"');
    expect(seed).toContain("./scripts:/app/scripts");
    expect(seed).toMatch(/^ {6}target: dev$/m);
    expect(seed).toMatch(/^ {4}image: warpdrive-dev$/m);
  });

  it("generates the dovecot certificate with a one-shot before dovecot starts", () => {
    const init = service("dovecot-init");
    expect(init).toMatch(/^ {4}image: docker.io\/alpine:3\.20$/m);
    expect(init).toContain("apk add --no-cache openssl");
    expect(init).toContain("./contrib/dovecot/generate.sh:/init/generate.sh:ro");
    expect(init).toContain("./contrib/dovecot/generated:/generated");
    expect(init).toContain('restart: "no"');
    expect(service("dovecot")).toMatch(
      /dovecot-init:\n\s+condition: service_completed_successfully/,
    );
  });

  it("includes Mailpit in the generated certificate names", () => {
    expect(dovecotGenerate).toContain("DNS:mailpit");
  });

  it("leaves the tls key readable by a dovecot that is not the file owner", () => {
    const chmods = dovecotGenerate.match(/chmod 0644 "\$GENERATED_DIR\/tls\.key"/g);
    expect(chmods).toHaveLength(2);
    expect(dovecotGenerate).toContain('chmod 0600 "$GENERATED_DIR/ca.key"');
    expect(dovecotGenerate).not.toContain(
      'chmod 0600 "$GENERATED_DIR/ca.key" "$GENERATED_DIR/tls.key"',
    );
  });

  it("runs mailpit with chaos enabled and STARTTLS for the SMTP failure tests", () => {
    const mailpit = service("mailpit");
    expect(mailpit).toMatch(/^ {4}image: docker.io\/axllent\/mailpit:v1\.34$/m);
    expect(mailpit).toContain('MP_ENABLE_CHAOS: "true"');
    expect(mailpit).toContain("MP_SMTP_TLS_CERT: /etc/mailpit/tls/tls.crt");
    expect(mailpit).toContain("MP_SMTP_TLS_KEY: /etc/mailpit/tls/tls.key");
    expect(mailpit).toContain("./contrib/dovecot/generated:/etc/mailpit/tls:ro");
    expect(mailpit).toMatch(/dovecot-init:\n\s+condition: service_completed_successfully/);
    expect(mailpit).toMatch(/ports:\s*\n\s+- "1025:1025"\n\s+- "8025:8025"/);
  });
});
