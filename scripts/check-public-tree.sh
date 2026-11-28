#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
FORBIDDEN_LIST="${PUBLIC_TREE_FORBIDDEN:-$SCRIPT_DIR/public-tree-forbidden.txt}"
TREE="${1:-.}"

[ -d "$TREE" ] || { echo "check-public-tree: no such directory: $TREE" >&2; exit 2; }
[ -f "$FORBIDDEN_LIST" ] || { echo "check-public-tree: cannot read $FORBIDDEN_LIST, refusing to report a clean tree" >&2; exit 2; }
TREE="$(cd "$TREE" && pwd)"

FOUND="$(
  while IFS= read -r entry; do
    [ -n "$entry" ] || continue
    for path in "$TREE"/$entry; do
      [ -e "$path" ] || continue
      if [ -d "$path" ]; then find "$path" -type f; else echo "$path"; fi
    done
  done < "$FORBIDDEN_LIST" | sed "s|^$TREE/||" | sort -u
)"

if [ -n "$FOUND" ]; then
  echo "check-public-tree: paths that must never ship are in the tree:" >&2
  echo "$FOUND" >&2
  exit 1
fi
echo "check-public-tree: clean"
