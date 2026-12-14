#!/bin/sh
set -eu

OUT="${1:-/app/contrib/dev-ca-bundle.pem}"

: > "$OUT"
for cert in contrib/authelia/generated/ca.crt contrib/dovecot/generated/ca.crt; do
  if [ -s "$cert" ]; then
    cat "$cert" >> "$OUT"
  fi
done
