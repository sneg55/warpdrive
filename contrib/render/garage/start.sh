#!/bin/sh
set -eu

: "${RPC_SECRET_SEED:?RPC_SECRET_SEED is required}"
GARAGE_RPC_SECRET=$(printf %s "$RPC_SECRET_SEED" | sha256sum | cut -d ' ' -f 1)
export GARAGE_RPC_SECRET

cat > /etc/garage.toml <<TOML
metadata_dir = "/var/lib/garage/meta"
data_dir = "/var/lib/garage/data"
db_engine = "sqlite"
metadata_fsync = true
data_fsync = true
replication_factor = 1
rpc_bind_addr = "127.0.0.1:3901"
rpc_public_addr = "127.0.0.1:3901"
[s3_api]
s3_region = "garage"
api_bind_addr = "0.0.0.0:${PORT:-3900}"
TOML

exec garage server --single-node --default-bucket
