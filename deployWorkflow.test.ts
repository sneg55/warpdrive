import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const deployWorkflowPath = new URL("./.github/workflows/deploy.yml", import.meta.url);
const hasDeployWorkflow = existsSync(deployWorkflowPath);
const workflow = hasDeployWorkflow ? readFileSync(deployWorkflowPath, "utf8") : "";

function job(name: string): string {
  const match = new RegExp(`^ {2}${name}:$([\\s\\S]*?)(?=^ {2}\\w+:$|$(?![\\s\\S]))`, "m").exec(
    workflow,
  );
  if (match === null) throw new Error(`no such job: ${name}`);
  return match[1] ?? "";
}

describe.skipIf(!hasDeployWorkflow)("deploy workflow", () => {
  it("runs its checks on pull requests, not only after the merge", () => {
    expect(workflow).toMatch(/^ {2}pull_request:$/m);
  });

  it("builds an image for every commit on main, so a tag has something to promote", () => {
    expect(job("build")).toMatch(/refs\/heads\/main/);
  });

  it("never builds or deploys from a pull request, so a proposal cannot reach the box", () => {
    expect(job("build")).toMatch(/if: /);
    expect(job("build")).not.toMatch(/pull_request/);
    expect(job("deploy")).not.toMatch(/pull_request/);
  });

  it("ships on a tag, so merging to main no longer deploys prod by itself", () => {
    expect(workflow).toMatch(/tags: \['v\*'\]/);
    const deploy = job("deploy");
    expect(deploy).toMatch(/refs\/tags\/v/);
    expect(deploy).toMatch(/workflow_dispatch/);
  });

  it("boots the image before it pushes one, so a commit that cannot start has nothing to deploy", () => {
    const build = job("build");
    const boot = build.indexOf("--target smoke");
    expect(boot).toBeGreaterThan(-1);
    expect(boot).toBeLessThan(build.indexOf("build-push-action"));
  });

  it("promotes the image main already built rather than rebuilding at tag time", () => {
    expect(job("deploy")).not.toMatch(/build-push-action/);
    expect(job("deploy")).toMatch(/github\.sha/);
  });

  it("refuses to deploy a commit that was never built, instead of pulling a tag that is not there", () => {
    expect(job("deploy")).toMatch(/manifest inspect/);
  });

  it("serialises prod deploys, so two tags pushed together cannot race on the box", () => {
    expect(job("deploy")).toMatch(/concurrency:/);
  });

  it("checks lint and types in the gate, since a pull request never reaches the build job", () => {
    const checks = job("checks");
    expect(checks).toMatch(/command: pnpm lint\b/);
    expect(checks).toMatch(/command: pnpm typecheck\b/);
    expect(checks).toMatch(/run: \$\{\{ matrix\.command \}\}/);
  });

  it("builds the app in the gate, since some import errors appear only in a production bundle", () => {
    expect(job("checks")).toMatch(
      /- name: production build\n {12}command: bash scripts\/ci\/production-build\.sh$/m,
    );
  });

  it("names no check after a job, since a skipped job of the same name hides a failed check", () => {
    const jobs = [...workflow.matchAll(/^ {2}(\w+):$/gm)].map(([, name]) => name);
    const checks = [...job("checks").matchAll(/^ {10}- name: (.+)$/gm)].map(([, name]) => name);
    expect(checks).toContain("lint");
    expect(checks.filter((name) => jobs.includes(name))).toEqual([]);
  });

  it("gives every check that type-checks the app 4 GB of heap, since Node's default runs out on the runner", () => {
    const checks = job("checks");
    for (const command of ["pnpm typecheck", "bash scripts/ci/production-build.sh"]) {
      const row = checks.slice(checks.indexOf(`command: ${command}`)).split("- name:")[0];
      expect(row).toMatch(/node_options: --max-old-space-size=4096$/m);
    }
  });

  it("splits the unit suite over every shard exactly once, so no test file is dropped", () => {
    const shards = [...job("checks").matchAll(/command: pnpm test:unit --shard=(\d+)\/(\d+)$/gm)];
    const total = shards.length;
    expect(total).toBeGreaterThan(1);
    expect(shards.map(([, index]) => Number(index)).sort((a, b) => a - b)).toEqual(
      Array.from({ length: total }, (_, i) => i + 1),
    );
    for (const [, , of] of shards) expect(Number(of)).toBe(total);
  });

  it("looks for an already tested tree only on a push to main", () => {
    expect(job("tree")).toMatch(
      /if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'$/m,
    );
  });

  it("falls back to running the checks when the tested tree lookup fails", () => {
    expect(job("tree")).toMatch(/continue-on-error: true/);
    expect(job("checks")).toMatch(/if: .*!cancelled\(\)/);
    expect(job("checks")).toMatch(/needs\.tree\.outputs\.tested != 'true'/);
  });

  it("accepts skipped checks only when the tree was already tested", () => {
    const test = job("test");
    expect(test).toMatch(/needs\.tree\.outputs\.tested/);
    expect(test).toMatch(
      /test "\$CHECKS_RESULT" = success \|\| \{ test "\$CHECKS_RESULT" = skipped && test "\$TREE_TESTED" = true; \}$/m,
    );
  });

  it("records the tested tree only for a pull request, and only after the checks are required", () => {
    const test = job("test");
    expect(test.match(/if: github\.event_name == 'pull_request'$/gm)).toHaveLength(3);
    expect(test.indexOf("Require every check to pass")).toBeLessThan(
      test.indexOf("upload-artifact"),
    );
  });

  it("builds on the test result itself, since a skipped check upstream would skip the build too", () => {
    const build = job("build");
    expect(build).toMatch(/if: .*!cancelled\(\)/);
    expect(build).toMatch(/needs\.test\.result == 'success'/);
  });

  it("runs the OSS publish guard, which nothing ran and which sat red because of it", () => {
    expect(job("checks")).toMatch(/pnpm test:oss$/m);
  });

  it("scans the whole private tree for secrets in the gate, so no image is built for a commit carrying one", () => {
    expect(job("checks")).toMatch(
      /- name: secrets\n {12}command: .*bash scripts\/secret-scan\.sh --config oss\/gitleaks\.toml \.$/m,
    );
  });

  it("runs the publish guard tests where gitleaks is installed, so the secret gates are proven able to fail", () => {
    expect(job("checks")).toMatch(
      /command: export PATH="\$\(bash scripts\/install-gitleaks\.sh\):\$PATH" && bash oss\/guard\.test\.sh && /,
    );
  });

  it("runs the pre-commit secret hook tests where gitleaks is installed, so the local gate is proven able to refuse", () => {
    expect(job("checks")).toMatch(/&& bash scripts\/pre-commit-secrets\.test\.sh && /);
  });

  it("runs the checks on the pool whose image already holds Node, pnpm and the packages", () => {
    const checks = job("checks");
    expect(checks).toMatch(/runs-on: warpdrive-checks$/m);
    expect(checks).not.toMatch(/setup-node|action-setup/);
  });

  it("unpacks the image's store before installing, and still downloads what a changed lockfile adds", () => {
    const checks = job("checks");
    const unpack = checks.indexOf("tar -xf /opt/warm/store.tar");
    const install = checks.indexOf("pnpm install --frozen-lockfile --prefer-offline");
    expect(unpack).toBeGreaterThan(-1);
    expect(install).toBeGreaterThan(unpack);
  });

  it("runs the checks side by side, so the gate takes as long as its slowest check and not their sum", () => {
    expect(job("checks")).toMatch(/^ {6}matrix:$/m);
  });

  it("lints on two eslint workers, since three or more come within 3 GiB of the runner's 12 GiB memory limit", () => {
    expect(job("checks")).toMatch(/command: pnpm lint --concurrency 2$/m);
  });

  it("lets every check finish when one fails, so a single run reports all the failures", () => {
    expect(job("checks")).toMatch(/fail-fast: false/);
  });

  it("fails the test job when a check fails, since a job skipped by a failed need reads as a pass", () => {
    const test = job("test");
    expect(test).toMatch(/needs: \[tree, checks\]/);
    expect(test).toMatch(/if: .*!cancelled\(\)/);
    expect(test).toMatch(/needs\.checks\.result/);
  });

  it("keeps the gate off tags, whose commit was already gated on main", () => {
    expect(job("checks")).toMatch(/if: .*!startsWith\(github\.ref, 'refs\/tags\/'\)/);
    expect(job("test")).toMatch(/if: .*!startsWith\(github\.ref, 'refs\/tags\/'\)/);
  });

  it("builds only behind the test job, so an image for a commit still proves the gate passed", () => {
    expect(job("build")).toMatch(/needs: test/);
  });

  it("fails the deploy when the app does not come up healthy", () => {
    const deploy = job("deploy");
    expect(deploy).toMatch(/Health\.Status/);
    expect(deploy).toMatch(/exit 1/);
  });

  it("gives every remote session the image ref its compose commands need", () => {
    const sessions = job("deploy").split("ssh -i ~/.ssh/id_deploy").slice(1);
    expect(sessions.length).toBeGreaterThan(0);
    for (const session of sessions) {
      expect(session).toMatch(/WARPDRIVE_IMAGE=/);
    }
  });

  it("removes every unused image older than a week, since a plain prune keeps each deploy's tagged 1.4 GB image forever", () => {
    expect(job("deploy")).toMatch(/docker image prune -af --filter "?until=168h"?/);
  });
});
