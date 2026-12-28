import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const url = (path: string): URL => new URL(path, import.meta.url);
const hasRunnerImage = existsSync(url("./oss"));
const read = (path: string): string => (hasRunnerImage ? readFileSync(url(path), "utf8") : "");

const DOCKERFILE = "./scripts/ci/runner.Dockerfile";
const WORKFLOW = "./.github/workflows/runner-image.yml";

describe.skipIf(!hasRunnerImage)("check runner image", () => {
  it("installs the pnpm version package.json pins", () => {
    const pinned = /"packageManager": "pnpm@([\d.]+)"/.exec(read("./package.json"))?.[1];
    expect(pinned).toBeDefined();
    expect(read(DOCKERFILE)).toMatch(new RegExp(`^ARG PNPM_VERSION=${pinned}$`, "m"));
  });

  it("installs the Node major .nvmrc names", () => {
    const major = read("./.nvmrc").trim();
    expect(read(DOCKERFILE)).toMatch(
      new RegExp(`^FROM node:${major}-[a-z]+(-slim)? AS node$`, "m"),
    );
  });

  it("warms the store from the lockfile without copying repository files into a layer", () => {
    const dockerfile = read(DOCKERFILE);
    expect(dockerfile).toMatch(/--mount=type=bind,source=pnpm-lock\.yaml,/);
    expect(dockerfile).toMatch(/pnpm fetch/);
    expect(dockerfile).not.toMatch(/^(COPY|ADD) (?!--from=)/m);
  });

  it("ships the store as one tar, since linking files out of an image layer copies each one", () => {
    expect(read(DOCKERFILE)).toMatch(
      /tar -cf \/opt\/warm\/store\.tar -C "\$HOME\/\.local\/share\/pnpm" store/,
    );
    expect(read(DOCKERFILE)).toMatch(/rm -rf node_modules "\$HOME\/\.local\/share\/pnpm\/store"/);
  });

  it("runs as the runner user, which the base image's entrypoint expects", () => {
    const users = [...read(DOCKERFILE).matchAll(/^USER (\w+)$/gm)].map(([, user]) => user);
    expect(users.at(-1)).toBe("runner");
  });

  it("rebuilds when the packages, the pnpm settings, the Node version or the image change on main", () => {
    const workflow = read(WORKFLOW);
    expect(workflow).toMatch(/branches: \[main\]/);
    for (const path of [
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      ".nvmrc",
      "scripts/ci/runner.Dockerfile",
    ])
      expect(workflow).toContain(`- ${path}\n`);
  });

  it("never publishes an image from a pull request", () => {
    expect(read(WORKFLOW)).not.toMatch(/pull_request/);
  });

  it("stays out of the public mirror", () => {
    for (const list of ["./oss/strip.txt", "./scripts/public-tree-forbidden.txt"]) {
      expect(read(list)).toMatch(/^\.github\/workflows\/runner-image\.yml$/m);
      expect(read(list)).toMatch(/^scripts\/ci$/m);
    }
  });
});
