#!/usr/bin/env bash
set -euo pipefail

CONFIG=""
TREE=""
while [ -n "${1:-}" ]; do
  case "$1" in
    --config) CONFIG="$2"; shift 2 ;;
    *) TREE="$1"; shift ;;
  esac
done

[ -n "$CONFIG" ] || { echo "secret-scan: --config is required, so the tree being scanned cannot choose its own rules" >&2; exit 2; }
[ -f "$CONFIG" ] || { echo "secret-scan: no such config: $CONFIG" >&2; exit 2; }
[ -n "$TREE" ] && [ -d "$TREE" ] || { echo "secret-scan: usage: secret-scan.sh --config <file> <dir>" >&2; exit 2; }
GITLEAKS="${GITLEAKS_BIN:-gitleaks}"
command -v "$GITLEAKS" >/dev/null 2>&1 || { echo "secret-scan: gitleaks not found, refusing to report a clean tree" >&2; exit 2; }

CONFIG="$(cd "$(dirname "$CONFIG")" && pwd)/$(basename "$CONFIG")"
COPY="$(mktemp -d)"
EMPTY_IGNORE="$(mktemp -d)"
trap 'rm -rf "$COPY" "$EMPTY_IGNORE"' EXIT

if git -C "$TREE" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git -C "$TREE" ls-files -z --cached --others --exclude-standard \
    | while IFS= read -r -d '' rel; do if [ -e "$TREE/$rel" ]; then printf '%s\0' "$rel"; fi; done \
    | (cd "$TREE" && tar -cf - --null -T -) | tar -xf - -C "$COPY"
else
  cp -R "$TREE/." "$COPY/"
fi
find "$COPY" -name .gitleaksignore -type f -exec rm -f {} +

"$GITLEAKS" detect --no-git --no-banner --redact --verbose --ignore-gitleaks-allow \
  --config "$CONFIG" --gitleaks-ignore-path "$EMPTY_IGNORE" --source "$COPY"
