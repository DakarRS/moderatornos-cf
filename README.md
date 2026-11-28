# Moderatornos

A directory of the Aternos moderators and a searchable library of fixes for common server problems. Visitors get the public site. Moderators sign in at `/admin` to edit people, categories, solution articles and birthdays.

Frontend based on [DakarRS/Moderatornos](https://github.com/DakarRS/Moderatornos).

![The public people page](docs/screenshot.png)

## Stack

Built with Hono on Cloudflare Workers and D1, and TanStack Start on Cloudflare Pages. It currently runs on Cloudflare's free tier.

Cloudflare products used:

- Pages: the public site, deployed with Direct Upload as one `_worker.js`.
- Workers: the API, the admin app and the scheduled jobs.
- D1: the database (SQLite with FTS5 search). Article images and avatars are stored in it too.
- Service binding: Pages hands `/admin` and `/admin-api` to the Worker.
- Cron Triggers: the daily Discord sync and birthday reminders.
- Workers cache (`caches.default`): edge cache for the public API.
- Turnstile: bot check on admin sign-in (optional).
- Web Analytics: cookieless visitor counts (optional, set `CF_BEACON_TOKEN`).

Main libraries: Hono, bcryptjs and marked in the Worker; React 19, TanStack Router and Start, Tailwind CSS 4, Radix UI and Vite in the site; Tiptap for the article editor.

Other services it calls: the Discord API (sync and reminders), Have I Been Pwned's password range API (admin password checks), and YouTube's no-cookie embeds in articles.

- `web/` is the public site (TanStack Start, React, Tailwind).
- `api/` is the Worker: JSON API, admin app, and the daily Discord sync and birthday reminders. Hono on D1.
- `editor/` builds the article editor used in the admin.

Birthdays are admin only. Only day and month are used for reminders, and the optional year is never shown outside the admin.

## Setup

Needs Node 22 or newer and a Cloudflare account. Log in once with `npx wrangler login`, or set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

1. Create the database and load the schema:

   ```sh
   cd api && npm install
   npx wrangler d1 create moderatornos
   npx wrangler d1 execute moderatornos --remote --file schema.sql
   npx wrangler d1 execute moderatornos --remote --file migrations/0002-birthdays.sql
   npx wrangler d1 execute moderatornos --remote --file migrations/0003-hidden-people.sql
   ```

   `d1 create` prints a config snippet. Do not copy it. Open `api/wrangler.toml` and replace `REPLACE_WITH_D1_ID` with the printed `database_id`. Keep `binding = "DB"` and `database_name = "moderatornos"`, the code and `scripts/add-admin.mjs` rely on them.

2. Pick the project name for the site and the addresses it will have. The Worker is `https://<worker>.<your-subdomain>.workers.dev` (`name` in `api/wrangler.toml`) and the site is `https://<project>.pages.dev`. In `api/wrangler.toml` set `SITE_URL` to the site address and `IMAGE_ORIGIN` to the Worker address. Both fall back to the address of the request if left as they are.

3. Set the secrets with `npx wrangler secret put NAME` (the first one creates the Worker):

   - `APP_KEY`: any long random string, used to sign sessions and encrypt stored values
   - `DISCORD_BOT_TOKEN`, `DISCORD_SYNC_TOKEN`, `BIRTHDAY_CHANNEL_ID`: for the Discord sync and reminders
   - `TURNSTILE_SECRET`: optional, with `TURNSTILE_SITEKEY` in `wrangler.toml`

4. Build the editor, then deploy the Worker:

   ```sh
   (cd ../editor && npm install && npm run build)
   npx wrangler deploy
   ```

   The cron trigger uses 3 of the 5 cron triggers a free Cloudflare account gets. If the account is already at its limit, the deploy uploads the Worker but fails on the triggers (error 10072). Remove the `[triggers]` block, or free up some triggers, and deploy again.

5. Create the first admin (more users are invited from the admin):

   ```sh
   ADMIN_PASSWORD='a long passphrase' node scripts/add-admin.mjs yourname
   ```

6. Create the Pages project once, then deploy the site. It needs the project name and the Worker name from above:

   ```sh
   cd ../web && npm install
   npx wrangler pages project create <project> --production-branch main
   API_URL=https://<worker>.<your-subdomain>.workers.dev SITE_URL=https://<project>.pages.dev \
     PAGES_PROJECT=<project> API_WORKER=<worker> scripts/deploy-pages.sh main
   ```

   The branch argument defaults to `preview`. Optional build variables: `IMAGE_ORIGINS` (defaults to `API_URL`) and `CF_BEACON_TOKEN` for Cloudflare Web Analytics.

If you change `SITE_URL`, `IMAGE_ORIGIN` or `TURNSTILE_SITEKEY` later, run `npx wrangler deploy` in `api/` again.

### Adding people

In the admin, open People and choose Add person. Enter a name, a Discord id, or both. With a Discord id and `DISCORD_BOT_TOKEN` set, the name and avatar are filled from Discord, and the daily sync keeps them current. Then open the person and pick a category: people show on the public site once they are in one.

On a person's page in the admin you can also change the Discord id, hide the person from the public site (reversible, nothing is deleted), or delete them permanently (admins only). Every one of these is recorded in the Audit tab.

On the People tab, Sync Discord now refreshes names and avatars for everyone with a Discord id without waiting for the daily run. On the Categories tab, the Up and Down buttons set the order of the public category tabs.

## Development

```sh
cd api && npx wrangler dev        # API and admin, with a local D1
cd api && npm test                # birthday reminder dates
cd web && npm run dev             # site on :3100, reads the API at API_URL
cd web && npm run typecheck
cd web && npm run a11y            # axe over the main pages, needs Chrome
```

To try the Worker locally, apply `schema.sql` and the migration with `--local` instead of `--remote`, copy `api/.dev.vars.example` to `api/.dev.vars` and set `APP_KEY`, and use `scripts/add-admin.mjs yourname --local`.
