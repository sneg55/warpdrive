---
sidebar_position: 2
title: Kubernetes
description: "Run Warpdrive on Kubernetes with the Helm chart in contrib/kubernetes: database, workloads, migrations, secrets, S3 CORS, and sign-in."
---

# Kubernetes

The `contrib/kubernetes/` directory contains one Helm chart, `warpdrive` which assumes:

- a TLS-terminating ingress (for example Traefik)
- a CloudNativePG operator
- a dynamic volume provisioner for block storage
- and an S3 provider the browsers can reach

and provisions the CloudNativePG database and the 3 workloads:

| Object | Compose service | Runs | Notes |
| --- | --- | --- | --- |
| CloudNativePG `Cluster` `database` | `postgres` | Postgres | publishes the `database-app` Secret |
| Deployment `app` | `app` | `next start`, port 3000 | probes read `/api/health` |
| Deployment `ws` | `ws` | `node dist/ws.mjs`, port 8080 | `LISTEN`/`NOTIFY` relay, presence |
| Deployment `worker` | `worker` | `node dist/worker.mjs` | pg-boss jobs |

- Every workload's init containers are `wait-for-db` then `migrate`, so none starts before
  the database is up and the migrations have been applied. To avoid races, the drizzle
  migrator serializes concurrent runs with a Postgres advisory lock, so the first pod applies
  the pending migrations and the rest wait and then no-op.
- `DATABASE_URL` is not in the Secret; each container composes it from the `database-app`
  Secret.
- The ingress sends `/_ws` to `ws` and everything else to `app`.
- There is no Garage: uploads go straight to the external bucket, not through the ingress.
- Set `image.repository` to `ghcr.io/sneg55/warpdrive` and `image.tag` to a release such as
  `v2.54.1`. The image is public, for amd64 and arm64. To run your own build instead, push it to
  a registry your nodes can pull from; the chart sets no pull secret.

## Deploy

1. Copy the `contrib/kubernetes/secrets/application.example.yaml` Secret as
  `contrib/kubernetes/secrets/application.yaml` (the file is git-ignored), and customize it:
  fill in the sign-in client and secret, the S3 credentials, and three random keys you can fill
  with `openssl rand -base64 32`: token encryption, the WebSocket ticket secret, and the MCP
  OAuth signing key.

2. Copy the default values `contrib/kubernetes/values.yaml` as `my_values.yml` and customize
  them: point `env.BASE_URL`, `env.NEXT_PUBLIC_WS_URL`, `env.WS_PUBLIC_URL`, and `ingress.host`
  at your public hostname, set `image.repository` and `image.tag` to your image, and set the `s3`
  block to your bucket.

3. Assuming the namespace is to be `crm`, create it and apply the secret:
  `kubectl create ns crm && kubectl -n crm apply -f contrib/kubernetes/secrets/application.yaml`

4. Deploy with helm: `helm install warpdrive ./contrib/kubernetes -n crm -f my_values.yml --timeout 15m --wait`

You can also override the values with `--set` for example to roll a new app release, re-run
with the new tag:

```sh
helm upgrade warpdrive ./contrib/kubernetes -n crm -f my_values.yml --timeout 15m --wait --set image.tag=<new-release-tag>
```

## Values

| Key | Default | Meaning |
| --- | --- | --- |
| `image.repository` | `registry.example.com/warpdrive` | image to run; replace with your own |
| `image.tag` | `latest` | image tag; pin a release tag in production |
| `postgres.enabled` | `true` | render the CloudNativePG Cluster |
| `postgres.cluster` | `database` | Cluster name; workloads read the `<cluster>-app` Secret |
| `postgres.instances` | `1` | replica count |
| `postgres.storageSize` | `5Gi` | data volume size |
| `postgres.storageClass` | `""` | block StorageClass; empty uses the cluster default |
| `ingress.enabled` | `true` | render the Ingress |
| `ingress.className` | `traefik` | IngressClass name |
| `ingress.host` | `crm.example.com` | routed hostname |
| `ingress.annotations` | Traefik TLS | annotations applied to the Ingress |
| `env.*` | sample | non-secret runtime environment, rendered to the `warpdrive` ConfigMap |
| `s3.*` | sample | non-secret S3 configuration, rendered to the `s3` ConfigMap |

## S3 CORS

Create the bucket and the credentials.

The bucket must allow CORS from `BASE_URL`, or browser uploads fail. The rule allows `GET`, `HEAD`,
and `POST`, and exposes `ETag` so the browser can confirm the upload, for example (`cors.xml`):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<CORSConfiguration xmlns="https://s3.amazonaws.com/doc/2006-03-01/">
  <CORSRule>
    <AllowedOrigin>https://crm.example.com</AllowedOrigin>
    <AllowedMethod>GET</AllowedMethod>
    <AllowedMethod>HEAD</AllowedMethod>
    <AllowedMethod>POST</AllowedMethod>
    <AllowedHeader>*</AllowedHeader>
    <ExposeHeader>ETag</ExposeHeader>
  </CORSRule>
</CORSConfiguration>
```

Apply it with the provider's tooling, then check a preflight request against an existing object:

```sh
s3cmd setcors cors.xml s3://<bucket>

curl -i -X OPTIONS \
  -H "Origin: https://crm.example.com" \
  -H "Access-Control-Request-Method: GET" \
  https://<s3-endpoint>/<bucket>/<object-key>
```

A working rule answers with `Access-Control-Allow-Origin`.

## SSO

Set `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, and `OIDC_ALLOWED_GROUPS` in `values.yaml` (the `env`
block), and `OIDC_CLIENT_SECRET` in the Secret. Provider requirements and the group gate are on
[Single sign-on](../administration/single-sign-on.md); groups are fail-closed, and admin status
stays in the app. An IdP that stores only a digest, such as Authelia, is configured with the digest
of the plain secret in the Secret.

Create the OIDC secrets and sync the IdP before rolling the app: a pod with `OIDC_ISSUER_URL` set
and no `OIDC_CLIENT_SECRET` crashes at boot.

## Related

- [Installation](../setup.md)
- [Updating](./updating.md)
- [Single sign-on](../administration/single-sign-on.md)
