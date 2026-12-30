import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  new URL("./.github/workflows/publish-image.yml", import.meta.url),
  "utf8",
);

describe("public image workflow", () => {
  it("runs for release tags only, never for a pull request, whose code nobody has reviewed", () => {
    expect(workflow).toMatch(/^on:\n {2}push:\n {4}tags: \["v\*"\]\n {2}workflow_dispatch:$/m);
    expect(workflow).not.toContain("pull_request");
    expect(workflow).not.toContain("branches:");
  });

  it("publishes only from the public mirror, and only from a release tag when started by hand", () => {
    expect(workflow).toMatch(
      /if: github\.repository == 'sneg55\/warpdrive' && startsWith\(github\.ref, 'refs\/tags\/v'\)/,
    );
  });

  it("builds each processor type on its own GitHub-hosted runner", () => {
    expect(workflow).toMatch(/runner: ubuntu-24\.04$/m);
    expect(workflow).toMatch(/runner: ubuntu-24\.04-arm$/m);
    expect(workflow).not.toContain("k8s-prod");
  });

  it("can write packages in its jobs and nothing else", () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(workflow.match(/packages: write/g)).toHaveLength(2);
    expect(workflow).not.toMatch(/contents: write/);
  });

  it("boots the image before anything is pushed", () => {
    const boot = workflow.indexOf("target: smoke");
    expect(boot).toBeGreaterThan(-1);
    expect(boot).toBeLessThan(workflow.indexOf("push-by-digest=true"));
  });

  it("stamps the release into the image, so the update banner knows its version", () => {
    expect(workflow).toMatch(/APP_VERSION=\$\{\{ github\.ref_name \}\}/);
  });

  it("moves latest only for the newest full release, so rebuilding an old tag cannot roll people back", () => {
    expect(workflow).toMatch(/latest=false/);
    expect(workflow).toMatch(
      /type=raw,value=latest,enable=\$\{\{ steps\.newest\.outputs\.tag == github\.ref_name \}\}/,
    );
    const pick = /git ls-remote --tags --refs .*\| (sed .*)\)"$/m.exec(workflow)?.[1] ?? "";
    const newestOf = (tags: string[]) =>
      execFileSync("bash", ["-c", pick], {
        input: tags.map((tag) => `0000\trefs/tags/${tag}\n`).join(""),
        encoding: "utf8",
      }).trim();
    expect(newestOf(["v2.9.1", "v2.54.0", "v2.53.0", "v2.55.0-rc.1"])).toBe("v2.54.0");
  });
});
