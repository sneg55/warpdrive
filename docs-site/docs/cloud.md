---
sidebar_position: 3
title: Deploy to the cloud
description: "Run Warpdrive on Railway, Render or Fly.io from one public image: what to prepare, each platform step by step, sign-in redirect URLs, custom domains and updates."
---

# Deploy to the cloud

If you don't want to manage a server, a hosting platform can run Warpdrive for you. All of
these use the same public image, `ghcr.io/sneg55/warpdrive`, and start the app, realtime
server and background worker in one container.

| Platform | How | What it costs |
| --- | --- | --- |
| [Railway](#railway) | One button and one form | Billed by use. Needs the Hobby plan or higher: the Free plan's 0.5 GB of memory is too little |
| [Render](#render) | One button and one form | About $41 a month for the default setup |
| [Fly.io](#flyio) | A few commands | Billed by use. Needs a card and the Developer plan, because the Free plan has no file storage |

Prices are from December 2026. Each platform shows its current ones before you deploy.

To run Warpdrive on your own server, follow [Installation](./setup.md) instead.

## Before you start

You need two things:

- **The first admin's email address.** That person becomes the admin when they first sign in.
- **One sign-in provider.** Either a Google Workspace OAuth client (client ID, client secret and
  your Workspace domain), or any OpenID Connect provider (issuer URL, client ID, client secret
  and the groups allowed in). Fill in all the fields for one and leave the other empty.
  [Installation](./setup.md) explains how to create a Google client, and
  [Single sign-on](./administration/single-sign-on.md) covers OpenID Connect.

Everything else, including the encryption keys, is created during setup. **Keep
`TOKEN_ENCRYPTION_KEY` the same for the life of the deployment**: if it changes, connected
mailboxes have to be connected again.

## Railway

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/BUcYI3)

1. Click the button, then **Deploy Now**.
2. Next to Warpdrive, click **Configure**. Fill in `SEED_ADMIN_EMAIL` and the fields for your
   sign-in provider, then save.
3. Click **Deploy**. Railway creates the app, a Postgres database and a storage bucket.
4. Open the Warpdrive service to find its address, then
   [register the redirect URLs](#register-the-redirect-urls).

## Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sneg55/warpdrive)

1. Click the button and give the Blueprint a name.
2. Fill in `SEED_ADMIN_EMAIL` and the fields for your sign-in provider. Leave the others empty.
3. Check the price and click **Deploy Blueprint**. Render creates the app, a Postgres database
   and a file storage service with its own disk.
4. Open the `warpdrive` service to find its address, then
   [register the redirect URLs](#register-the-redirect-urls). The address can end in extra
   letters, such as `warpdrive-ab12.onrender.com`, so copy it from the dashboard.

The database starts on Render's smallest paid plan. Move it to a larger one in the dashboard as
your team grows.

Render can apply later changes to our `render.yaml` to your setup, which can change what you pay.
To decide for yourself, open the Blueprint's **Settings** and set **Auto Sync** to **No**.

## Fly.io

Install [`flyctl`](https://fly.io/docs/flyctl/install/), run `fly auth login`, and switch your
organization to the Developer plan under **Billing**. Then pick a name, which becomes your address
(`https://<name>.fly.dev`):

```sh
APP=my-warpdrive
REGION=iad

mkdir "$APP" && cd "$APP"
curl -fsSLO https://raw.githubusercontent.com/sneg55/warpdrive/main/fly.toml
fly launch --copy-config --name "$APP" --region "$REGION" --ha=false --no-deploy --yes
```

Create the database. The first command prints its ID, which the second one needs:

```sh
fly mpg create --name "$APP-db" --region "$REGION" --plan dev-256
fly mpg attach <database-id> --app "$APP" --hide-connection-string
```

Create the file storage. Fly's storage partner, Tigris, asks you to accept its terms the first
time:

```sh
fly storage create --app "$APP" --name "$APP-files"
```

Set the keys and your sign-in provider. This example uses Google; for OpenID Connect, set
`OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` and `OIDC_ALLOWED_GROUPS` instead:

```sh
fly secrets set --app "$APP" --stage \
  WS_TICKET_SECRET="$(openssl rand -hex 32)" \
  TOKEN_ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  OAUTH_SIGNING_KEY="$(openssl rand -base64 32)" \
  SEED_ADMIN_EMAIL=you@example.com \
  GOOGLE_OAUTH_CLIENT_ID=... \
  GOOGLE_OAUTH_CLIENT_SECRET=... \
  GOOGLE_WORKSPACE_DOMAIN=example.com

fly deploy --ha=false
```

Create the storage and set the secrets **before** the first deploy, because Warpdrive won't
start without them. If you choose a larger database plan, leave its connection pooler in
**Session** mode: Warpdrive's realtime updates need it.

## Register the redirect URLs

Your address is only known after the first deploy, so add these to your sign-in provider then.
Until you do, signing in fails.

| Provider | Redirect URL |
| --- | --- |
| Google | `https://<your-address>/auth/callback` |
| Google, to connect Gmail mailboxes | `https://<your-address>/api/gmail/oauth/callback` |
| OpenID Connect | `https://<your-address>/auth/callback/oidc` |

## Use your own domain

1. Add the domain to the Warpdrive service in your platform's dashboard, and create the DNS
   record it asks for.
2. Set `BASE_URL` on the service to the new address, for example `https://crm.example.com`.
3. Register the redirect URLs for the new address, then redeploy.

## Update

A new release doesn't change a running deployment. Migrations run by themselves on the next start.

- **Railway:** open the Warpdrive service, then **Redeploy** from the menu of the active deployment.
- **Render:** open the `warpdrive` service, then **Manual Deploy**.
- **Fly.io:** run `fly deploy --ha=false` in the folder that holds `fly.toml`.

## If it doesn't start

Open the service's logs. When a setting is missing or wrong, Warpdrive stops and names it, for
example `Invalid environment: SEED_ADMIN_EMAIL: SEED_ADMIN_EMAIL is required in production`.

If the app works but uploads fail, look for `file uploads do not work yet`. Warpdrive keeps
retrying by itself while storage starts.
