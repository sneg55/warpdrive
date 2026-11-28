#!/usr/bin/env bash
set -euo pipefail

GITLEAKS_VERSION="8.30.1"
GITLEAKS_LINUX_X64_SHA256="551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb"

[ "$(uname -s)-$(uname -m)" = "Linux-x86_64" ] \
  || { echo "install-gitleaks: only linux x86_64 has a pinned digest here; install gitleaks $GITLEAKS_VERSION yourself" >&2; exit 2; }

DEST="${RUNNER_TEMP:-$(mktemp -d)}/gitleaks-$GITLEAKS_VERSION"
mkdir -p "$DEST"
ARCHIVE="$DEST/gitleaks.tar.gz"
curl -fsSL --retry 3 -o "$ARCHIVE" \
  "https://github.com/gitleaks/gitleaks/releases/download/v$GITLEAKS_VERSION/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
printf '%s  %s\n' "$GITLEAKS_LINUX_X64_SHA256" "$ARCHIVE" | sha256sum -c - >&2
tar -xzf "$ARCHIVE" -C "$DEST" gitleaks
echo "$DEST"
