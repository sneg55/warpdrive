import { compareVersions } from "./compareVersions";
import { releasePageUrl } from "./constants";
import type { ReleaseRow, VersionStatus } from "./types";

const OFF: Omit<VersionStatus, "current" | "disabled" | "commit" | "currentReleaseUrl"> = {
  latest: null,
  releaseUrl: null,
  releaseNotes: null,
  updateAvailable: null,
  checkedAt: null,
};

export function computeStatus(
  current: string,
  row: ReleaseRow | null,
  disabled: boolean,
  commit: string,
): VersionStatus {
  const info = {
    current,
    commit: commit.length === 0 ? null : commit,
    currentReleaseUrl: current === "dev" ? null : releasePageUrl(`v${current}`),
  };
  if (disabled) return { ...info, ...OFF, disabled: true };
  if (row === null) return { ...info, ...OFF, disabled: false };
  return {
    ...info,
    latest: row.latestTag,
    releaseUrl: row.releaseUrl,
    releaseNotes: row.releaseNotes,
    updateAvailable: compareVersions(current, row.latestTag),
    checkedAt: row.fetchedAt.toISOString(),
    disabled: false,
  };
}
