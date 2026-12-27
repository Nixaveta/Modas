# Modas

Private, receive-only web inbox for a single owner and multiple addresses on one Cloudflare domain. Search sender, subject, recipient and preview text. Filter by address or unread status. The reader shows plain text, including a text conversion of HTML-only mail. Attachments are downloads.

## Local demo

Use Node.js 24 and npm. From the repository root run:

```sh
npm ci
npm run demo
```

Open http://127.0.0.1:8788 on the same machine. This loopback-only demo runs in memory with sample messages and simulated routing rules. Restart to reset. It refreshes mail every 30 seconds or on demand. Address controls change local data only.

For a temporary live test, stop the demo and run `npm run demo:mail`. Open **Try Mail.tm** for the address. This explicitly requests one temporary mailbox from [Mail.tm](https://mail.tm/) and imports its most recent 30 messages every 15 seconds into the local demo. Use test data only. Deleting an imported message in Modas removes the local copy. Use Ctrl+C to request account deletion. Forced shutdown or network failure may leave the temporary account on Mail.tm. If the service has no public domain available, the demo falls back to sample messages. [Mail.tm API terms](https://docs.mail.tm/)

## Checks

```sh
npm test
npm run build
npx wrangler deploy --dry-run -c wrangler.example.jsonc
```

The production build writes `dist/`. The optional Mail.tm integration runs only in the local demo process. Automated tests use fixtures, SQLite and simulated storage and routing.

## Deploy on Cloudflare

### Update the production Worker

Git tracks `wrangler.jsonc` as the production configuration for `modas` at `mail.moderator.asia`. It defines the hostname, static assets, Access issuer and audience, zone ID, D1 database, private R2 bucket and queue consumer. Preserve this file during updates. GitHub Actions uses `wrangler.example.jsonc` for its dry run.

In **Workers & Pages → modas → Settings → Build**, check the [Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) against these values.

| Setting | Value |
| --- | --- |
| Repository and production branch | `Nixaveta/Modas`, `main` |
| Root directory | Repository root |
| Build command | `npm run build` (generates `dist/`) |
| Deploy command | `npx wrangler deploy` (uses the tracked production configuration) |

1. Run the checks above. To validate the production bindings locally after building, run `npx wrangler deploy --dry-run` from the repository root.
2. If the update needs a new D1 migration, review it and apply it before deploying code that depends on it. The commands above do not run migrations. Verify compatibility with the running Worker before applying `npx wrangler d1 migrations apply modas --remote`.
3. Merge the reviewed changes into `main`. Workers Builds deploys eligible pushes automatically. Check the build log and deployed commit in Cloudflare. GitHub Actions runs checks and publishes tagged GitHub releases separately.
4. Open the inbox in a private window. Confirm Cloudflare Access requires sign-in, then verify the inbox loads after authentication.

### Pull requests and build triggers

For this private inbox, use GitHub Actions to check pull requests and Workers Builds to deploy production. Configure these settings under **Workers & Pages → modas → Settings → Build**.

- **Branch control** — keep `main` as the production branch and clear **Enable Preview Builds**. The [preview build trigger](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) is separate from Wrangler's `preview_urls` setting. The default preview command needs a separate `previews` configuration. Keep production storage and secrets isolated. [Worker Previews](https://developers.cloudflare.com/workers/previews/) cannot run the queue consumer that indexes incoming mail.
- **Build watch paths** — keep `*` in Include paths and add `README.md` to Exclude paths. This skips documentation-only deployments. A push that also changes an included source file still triggers a build. See [path matching rules](https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/).

For a local inbox preview with sample messages, run `npm run demo`. GitHub Actions still checks documentation-only pull requests.

### One-time setup for a new installation

For a separate deployment, use your own repository and replace the production settings with your own before connecting Workers Builds. In that separate repository, use `wrangler.example.jsonc` as the template for `wrangler.jsonc`. Set the hostname, domain, zone ID, Access application audience and issuer (team URL without a trailing slash). Match the resource names below to your configuration and keep `WORKER_NAME` equal to the deployed Worker name.

1. Enable Email Routing for the domain and review existing rules. Set up a self-hosted Cloudflare Access application protecting the entire mail hostname, including the API. Allow only the owner's identity. Use an independent login with MFA. Keep the R2 bucket private.
2. Authenticate Wrangler and create the resources once.

   ```sh
   npx wrangler login
   npx wrangler d1 create modas
   npx wrangler r2 bucket create modas-mail
   npx wrangler queues create modas-incoming
   npx wrangler queues create modas-failed
   ```

3. Enter the new database ID in your configuration. Run `npm ci` in the repository root, then build, migrate and deploy manually. The Worker rejects all web requests until both Access and the owner email are configured. Configure the R2 event notification once, before creating any addresses.

   ```sh
   npm run build
   npx wrangler d1 migrations apply modas --remote
   npx wrangler deploy
   npx wrangler secret put OWNER_EMAIL
   npx wrangler secret put ROUTING_TOKEN
   npx wrangler r2 bucket notification create modas-mail --event-types object-create --prefix incoming/ --queue modas-incoming
   ```

   Use the owner's Access email and a zone-scoped Cloudflare API token with **Email Routing Rules Write**. Store both values as Worker runtime secrets using the prompts above or **Settings → Variables and Secrets**. Workers Builds variables are available only during builds. Keep secret values, mailbox addresses and messages out of Git.

4. Confirm anonymous access is denied. Sign in and create two test addresses in **Manage addresses**. Send a plain message and an attachment to each. Verify delivery, unread counts, filtering, and history after disabling an address. Check the Email Routing activity log and queue before moving existing addresses.
5. Review all existing uses of catch-all before disabling it. While catch-all is active, mail to disabled or deleted addresses can still be routed elsewhere. Turn off subaddressing if only exact matches should be accepted.

## Operations

The email handler stores raw MIME in R2 with the envelope recipient. An R2 creation event triggers a Queue consumer that parses the message and writes its index to D1. Monitor the failed queue and re-drive failed notifications after fixing the cause. Large messages can exceed Worker resource limits. Check real attachment sizes on your plan before relying on delivery.

Modas manages exact-match rules named `Modas: address@domain` targeting its Worker. Reserve that naming convention. Changing an address rule preserves the inbox history. Deleting a message permanently removes its R2 object and D1 entry. Mail remains stored until deleted. Search includes the first 160 characters of message text.

[Email Routing](https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/) · [R2 notifications](https://developers.cloudflare.com/r2/buckets/event-notifications/) · [Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)

## Copyright

Copyright 2026 Nixaveta. All rights reserved. Third-party dependencies retain their own licenses. The build includes the DM Sans and Lucide license notices.
