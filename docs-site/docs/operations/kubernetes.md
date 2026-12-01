---
sidebar_position: 2
title: Kubernetes
description: "Run Warpdrive on Kubernetes with the kustomize manifests in contrib/kubernetes: workloads, secrets, S3 CORS, and sign-in."
---

# Kubernetes

The `contrib/kubernetes/` directory contains sample Kubernetes (k8s) manifests with kustomize
templating that map the compose stack into workloads on a cluster, assuming:

- a TLS ingress (Traefik in the sample)
- a CloudNativePG operator
- a dynamic volume provisioner that exposes the block storage class `standard`
- and an S3 provider the browsers can reach.

For the supported path, see [Installation](../setup.md).

## Workloads

| Object | Compose service | Runs | Notes |
| --- | --- | --- | --- |
| `deployment/app` | `app` | `next start`, port 3000 | probes read `/api/health` |
| `deployment/ws` | `ws` | `node dist/ws.mjs`, port 8080 | `LISTEN`/`NOTIFY` relay, presence |
| `deployment/worker` | `worker` | `node dist/worker.mjs` | pg-boss jobs |
| `job/migrate` | `migrate` | `node dist/migrate.mjs` | migrations, `BASE_CURRENCY` sync |
| `database-cluster` | `postgres` | CloudNativePG `Cluster` | publishes the `database-app` Secret |

- `migrate` runs once per release. Its init container waits up to five minutes for Postgres to
  accept connections, so the Job is safe to apply before the database cluster is ready.
- `DATABASE_URL` is not in the Secret; each pod composes it from the `database-app` Secret.
- The ingress sends `/_ws` to `ws` and everything else to `app`.
- There is no Garage. Uploads go straight to the external bucket, not through the ingress.
- The image is public, so no pull secret is required.

## Secrets

```sh
cd contrib/kubernetes
cp secrets/application.example.yaml secrets/application.yaml
```

Fill in the sign-in client and secret, the S3 credentials, and three `openssl rand -base64 32`
keys: token encryption, the WebSocket ticket secret, and the MCP OAuth signing key. Non-secret
settings go in `configmap/warpdrive.yaml`. The file is git-ignored, so apply it out of band:

```sh
kubectl -n <namespace> apply -f secrets/application.yaml
```

## S3 CORS

Create the bucket and the credentials.

The bucket must allow CORS from `BASE_URL`, or browser uploads fail. The rule allows `GET`, `HEAD`,
and `POST`, and exposes `ETag` so the browser can confirm the upload, for example (`cors.xml`):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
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

## Sign-in

Set `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, and `OIDC_ALLOWED_GROUPS` in `configmap/warpdrive.yaml`,
and `OIDC_CLIENT_SECRET` in the Secret. Provider requirements and the group gate are on
[Single sign-on](../administration/single-sign-on.md); groups are fail-closed, and admin status
stays in the app. An IdP that stores only a digest, such as Authelia, is configured with the digest
of the plain secret in the Secret.

Create the OIDC secrets and sync the IdP before rolling the app: a pod with `OIDC_ISSUER_URL` set
and no `OIDC_CLIENT_SECRET` crashes at boot.

## Related

- [Installation](../setup.md)
- [Updating](./updating.md)
- [Single sign-on](../administration/single-sign-on.md)
