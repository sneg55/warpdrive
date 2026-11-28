import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  new URL("./.github/workflows/public-tree.yml", import.meta.url),
  "utf8",
);
const installer = readFileSync(new URL("./scripts/install-gitleaks.sh", import.meta.url), "utf8");

describe("public tree workflow", () => {
  it("checks pull requests, every branch push and every tag, since each is a moment the tree is public", () => {
    expect(workflow).toMatch(/^ {2}pull_request:$/m);
    expect(workflow).toMatch(/^ {4}branches: \["\*\*"\]$/m);
    expect(workflow).toMatch(/^ {4}tags: \["\*\*"\]$/m);
  });

  it("runs only on the public mirror, so the private source repo spends no minutes on a skipped copy", () => {
    expect(workflow).toMatch(/if: github\.repository == 'sneg55\/warpdrive'/);
  });

  it("never runs a public repository's pull requests on the self-hosted cluster pool", () => {
    expect(workflow).not.toMatch(/k8s-prod/);
    expect(workflow).toMatch(/runs-on: ubuntu-24\.04/);
  });

  it("refuses the paths that are stripped before every publish", () => {
    expect(workflow).toMatch(/run: bash scripts\/check-public-tree\.sh \.$/m);
  });

  it("scans for secrets with a config named on the command line, not one the tree picks for itself", () => {
    expect(workflow).toMatch(/run: bash scripts\/secret-scan\.sh --config \.gitleaks\.toml \.$/m);
  });

  it("reads nothing but the repository contents", () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read$/m);
  });

  it("installs a pinned gitleaks release and checks its digest before running it", () => {
    expect(installer).toMatch(/GITLEAKS_VERSION="\d+\.\d+\.\d+"/);
    expect(installer).toMatch(/[0-9a-f]{64}/);
    expect(installer).toMatch(/sha256sum -c/);
  });
});
