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

1. Enable Email Routing for the domain and review existing rules. Set up a self-hosted Cloudflare Access application protecting the entire mail hostname, including the API. Allow only the owner's identity. Use an independent login with MFA. Keep the R2 bucket private.
2. Authenticate Wrangler and create the resources once.

```sh
npx wrangler login
npx wrangler d1 create modas
npx wrangler r2 bucket create modas-mail
npx wrangler queues create modas-incoming
npx wrangler queues create modas-failed
```

3. Copy `wrangler.example.jsonc` to the ignored `wrangler.jsonc`. Fill in the D1 ID, zone ID, Access application audience and issuer (team URL without trailing slash). Check the custom hostname, domain and resource names. Keep WORKER_NAME equal to the deployed Worker name.
4. Build, migrate and deploy. The Worker rejects all web requests until both Access and the owner email are configured. Configure the R2 event notification once, before creating any addresses.

```sh
npm run build
npx wrangler d1 migrations apply modas --remote
npx wrangler deploy
npx wrangler secret put OWNER_EMAIL
npx wrangler secret put ROUTING_TOKEN
npx wrangler r2 bucket notification create modas-mail --event-types object-create --prefix incoming/ --queue modas-incoming
```

Use the owner's Access email and a zone-scoped Cloudflare API token with **Email Routing Rules Write**. Enter them only at the secret prompts. Keep real addresses, tokens, messages and deployment configuration outside Git.

5. Confirm anonymous access is denied. Sign in and create two test addresses in **Manage addresses**. Send a plain message and an attachment to each. Verify delivery, unread counts, filtering, and history after disabling an address. Check the Email Routing activity log and queue before moving existing addresses.
6. Review all existing uses of catch-all before disabling it. While catch-all is active, mail to disabled or deleted addresses can still be routed elsewhere. Turn off subaddressing if only exact matches should be accepted.

## Operations

The email handler stores raw MIME in R2 with the envelope recipient. An R2 creation event triggers a Queue consumer that parses the message and writes its index to D1. Monitor the failed queue and re-drive failed notifications after fixing the cause. Large messages can exceed Worker resource limits. Check real attachment sizes on your plan before relying on delivery.

Modas manages exact-match rules named `Modas: address@domain` targeting its Worker. Reserve that naming convention. Changing an address rule preserves the inbox history. Deleting a message permanently removes its R2 object and D1 entry. Mail remains stored until deleted. Search includes the first 160 characters of message text.

[Email Routing](https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/) · [R2 notifications](https://developers.cloudflare.com/r2/buckets/event-notifications/) · [Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)

## Copyright

Copyright 2026 Nixaveta. All rights reserved. Third-party dependencies retain their own licenses. The build includes the DM Sans and Lucide license notices.
