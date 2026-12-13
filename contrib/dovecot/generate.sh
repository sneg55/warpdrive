#!/bin/sh
set -eu

GENERATED_DIR="${1:-/generated}"
ISSUER_HOST="dovecot.localhost"
OUTPUTS="ca.crt ca.key tls.crt tls.key"

all_present() {
  for name in $OUTPUTS; do
    [ -s "$GENERATED_DIR/$name" ] || return 1
  done
}

if all_present && openssl x509 -in "$GENERATED_DIR/tls.crt" -noout -ext subjectAltName 2>/dev/null | grep -q "DNS:mailpit"; then
  chmod 0644 "$GENERATED_DIR/tls.key" 2>/dev/null || {
    echo "generate.sh: cannot update $GENERATED_DIR/tls.key; delete the directory and restart" >&2
    exit 1
  }
  exit 0
fi

mkdir -p "$GENERATED_DIR"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

openssl genrsa -out "$work/ca.key" 4096 > /dev/null
openssl req -x509 -new -nodes -key "$work/ca.key" -sha256 -days 3650 \
  -subj "/CN=Warpdrive Dev CA" -out "$work/ca.crt"
openssl genrsa -out "$work/leaf.key" 2048 > /dev/null
openssl req -new -key "$work/leaf.key" -subj "/CN=$ISSUER_HOST" -out "$work/leaf.csr"
printf 'subjectAltName=DNS:%s,DNS:dovecot,DNS:mailpit,DNS:localhost,IP:127.0.0.1' "$ISSUER_HOST" > "$work/san.cnf"
openssl x509 -req -in "$work/leaf.csr" -CA "$work/ca.crt" -CAkey "$work/ca.key" \
  -CAcreateserial -days 1825 -sha256 -extfile "$work/san.cnf" -out "$work/leaf.crt" > /dev/null
cat "$work/leaf.crt" "$work/ca.crt" > "$work/tls.crt"
mv "$work/leaf.key" "$work/tls.key"

for name in $OUTPUTS; do
  if [ ! -s "$work/$name" ]; then
    echo "generate.sh: failed to generate $name" >&2
    exit 1
  fi
done

cp "$work/ca.crt" "$work/ca.key" "$work/tls.crt" "$work/tls.key" "$GENERATED_DIR/"
chmod 0600 "$GENERATED_DIR/ca.key"
chmod 0644 "$GENERATED_DIR/ca.crt" "$GENERATED_DIR/tls.crt"
chmod 0644 "$GENERATED_DIR/tls.key"

if [ "$(id -u)" -eq 0 ]; then
  chown -R "$(stat -c '%u:%g' "$GENERATED_DIR")" "$GENERATED_DIR"
fi

echo "dovecot-init: generated the dev certificates in $GENERATED_DIR"
