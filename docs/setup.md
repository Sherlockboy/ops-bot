# Setup

There are three ways to set up the bot. They end in the same place.

| Way | Best for | Where tokens are kept |
| --- | --- | --- |
| [Deploy button + web setup](#deploy-button-and-web-setup) | Most people. Everything happens in the browser. | Encrypted in D1 |
| [Setup wizard](#setup-wizard-on-your-computer) (`npm run setup`) | Working from a clone of the repo | Worker secrets |
| [By hand](#by-hand) | Full control, or when something needs fixing | Worker secrets |

You need these first, whichever way you choose:

- A Cloudflare account (the free plan is enough). If it has no `workers.dev` subdomain yet, pick one under **Workers & Pages**.
- A Telegram bot. Message [@BotFather](https://t.me/BotFather), send `/newbot`, and copy the token. Then, in the bot's settings in @BotFather, turn on topics for private chats.
- A Claude API key. If you have a Max, Ultra or Team plan, claim its monthly API credit by linking a Claude Console organization ([how](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans)), then create a key in that organization.

## Deploy button and web setup

1. Press **Deploy to Cloudflare** in the [README](../README.md). Cloudflare copies the repo to your GitHub account, creates the database, storage, queue, search index and Durable Object, and deploys the Worker.
2. Cloudflare asks for one value, `APP_SECRET`: a long password you choose. It unlocks the web setup until you connect your Telegram account, and it encrypts the tokens you enter. Keep it somewhere safe; changing it later means entering your tokens again.
3. Open `https://<your-worker>.workers.dev/admin`, enter `APP_SECRET`, and follow the steps:

| Step | What you do |
| --- | --- |
| Telegram bot | Paste the bot token, press **Connect Telegram**, then **Get owner link**. Open the link in Telegram and tap Start: you become the bot's only user. |
| Claude API | Paste the API key and save. |
| Integrations | Optional. Paste read-only tokens for Linear, Sentry, GitHub and GitLab. Each has a Test button and a link to where the token is created. |
| Google Drive | Optional. Create a Google OAuth client (the page shows the redirect URI to copy), save it, then press **Authorize with Google**. |
| Agent | Press **Create agent**. It sets up the agent, its sandbox and a vault holding your integration tokens. |

After you connect your Telegram account, `APP_SECRET` no longer logs you in. Send `/dashboard` to the bot for a login link. To change a token later, open **Settings** in the dashboard, save the new value, and press **Apply changes** on the Agent step.

## Setup wizard on your computer

```bash
git clone https://github.com/<you>/ops-bot && cd ops-bot
npm install
npx wrangler login
npm run setup
```

The wizard opens `http://127.0.0.1:8788` and walks through seven steps. It saves to `.dev.vars` (git-ignored), creates the Cloudflare resources with Wrangler, deploys, creates the agent, uploads secrets and connects Telegram. It listens on `127.0.0.1` only and needs the one-time link printed in your terminal.

Run it again any time to change a token, then press **Apply changes** on the Deploy step.

## By hand

Every token should be read-only. Secrets go in `.dev.vars` (git-ignored); [configuration.md](configuration.md#secrets) lists them all.

### 1. Telegram

1. Put the bot token in `TELEGRAM_BOT_TOKEN`.
2. Get your numeric user id from [@userinfobot](https://t.me/userinfobot) and put it in `OWNER_TELEGRAM_ID`.
3. Set `TELEGRAM_WEBHOOK_SECRET` and `KB_MCP_SECRET` to two different random strings (`openssl rand -hex 32`).

### 2. Claude

Put your API key in `ANTHROPIC_API_KEY`.

### 3. Integrations (optional)

| Integration | Where to create the token | Permissions | Variable |
| --- | --- | --- | --- |
| Linear | Settings → Security & access → Personal API keys | Read | `LINEAR_API_KEY` |
| Sentry | Settings → Auth Tokens | `org:read`, `project:read`, `event:read` | `SENTRY_TOKEN` |
| GitHub | Settings → Developer settings → Fine-grained tokens | Contents, Issues, Metadata: read-only | `GITHUB_TOKEN` |
| GitLab | User settings → Access tokens | `read_api`, `read_repository` | `GITLAB_TOKEN`, `GITLAB_HOST` |

GitHub repositories are checked out into the agent's sandbox automatically. GitLab projects are downloaded by the agent with your token when needed.

### 4. Google Drive (optional)

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and enable the **Google Drive API**.
2. Configure the consent screen (External), then **publish it to production**. Apps left in testing get refresh tokens that expire after 7 days.
3. Create an OAuth client of type **Desktop app** and select **Use this client for an AI-powered agent**. Google's Drive MCP server requires it.
4. Put the client id and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then run `npm run google:auth` and sign in. It saves `GOOGLE_REFRESH_TOKEN` to `.dev.vars`.

The bot asks for read access to Drive and write access only to files it creates. Reports go to an **Ops Bot Reports** folder with one subfolder per client.

### 5. Cloudflare resources

```bash
npx wrangler login
npx wrangler d1 create ops-bot
npx wrangler r2 bucket create ops-bot-files
npx wrangler queues create ops-bot-jobs
npx wrangler vectorize create ops-bot-kb --dimensions=768 --metric=cosine
```

Copy the `database_id` printed by `d1 create` into `wrangler.jsonc`.

### 6. Deploy

1. `npm run deploy` applies the database migrations and deploys. Put the Worker's URL in `PUBLIC_URL` in `wrangler.jsonc`.
2. `npm run agent:setup` creates the agent and writes `AGENT_ID`, `ENVIRONMENT_ID` and `VAULT_ID` to `.dev.vars`.
3. `npm run secrets:push`, then `npm run deploy` again, then `npm run webhook:set`.

Send `/help` to your bot. It should answer.

## Add clients

Add clients in the dashboard under **Clients**. Each gets its own Telegram topic. You can also use `/client add acme Acme Corp` in Telegram, or keep them in `config/clients.json` (copy the example file) and run `npm run clients:sync`, then `/client topics`.

Then forward an issue into a client's topic and send `/investigate`.
