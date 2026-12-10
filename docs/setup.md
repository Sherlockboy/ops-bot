# Setup

The easiest way to set up the bot is the wizard:

```bash
npm install
npm run setup
```

It opens `http://127.0.0.1:8788` in your browser and walks through seven steps. Each step saves to `.dev.vars` (git-ignored) and can test what you entered.

| Step | What happens |
| --- | --- |
| Telegram bot | Save the bot token and find your user id. Webhook and MCP secrets are generated for you. |
| Claude API | Save and test your Anthropic API key. |
| Integrations | Optional read-only tokens for Linear, Sentry, GitHub and GitLab, each with a Test button. |
| Google Drive | Optional. Save an OAuth client, then sign in with Google. |
| Cloudflare | After `npx wrangler login`, create the D1 database, R2 bucket, queue and Vectorize index, and the tables. |
| Deploy | Deploy, create the agent, upload secrets, deploy again and connect Telegram, in one click. |
| Finish | Open the bot, send `/dashboard`, and add your clients. |

Run `npm run setup` again any time to change a token, then press **Apply changes** on the Deploy step.

The wizard listens on `127.0.0.1` only and needs the one-time link printed in your terminal.

## Manual setup

The rest of this page explains each step and how to do it without the wizard. Every token you create should be read-only. All secrets go in `.dev.vars` (copy it from `.dev.vars.example`).

1. [Telegram bot](#1-telegram-bot)
2. [Claude API key](#2-claude-api-key)
3. [Integrations](#3-integrations)
4. [Google Drive](#4-google-drive-optional) (optional)
5. [Cloudflare resources](#5-cloudflare-resources)
6. [Deploy](#6-deploy)
7. [Add clients](#7-add-clients)

### 1. Telegram bot

1. In Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot` and follow the prompts. Put the token in `TELEGRAM_BOT_TOKEN`.
2. In @BotFather, open your bot's settings and turn on topics for private chats. The bot uses one topic per client.
3. Get your numeric user id from [@userinfobot](https://t.me/userinfobot) and put it in `OWNER_TELEGRAM_ID`. Only this user can use the bot.
4. Set `TELEGRAM_WEBHOOK_SECRET` and `KB_MCP_SECRET` to two different random strings:

   ```bash
   openssl rand -hex 32
   ```

### 2. Claude API key

The bot uses the Claude API, never a Claude subscription login.

1. If you have a Max, Ultra or Team plan, claim its monthly API credit by linking a Claude Console organization in your Claude billing settings ([how](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans)). Otherwise, add credit in the [Claude Console](https://platform.claude.com).
2. In that Console organization, create an API key and put it in `ANTHROPIC_API_KEY`.

### 3. Integrations

Each integration is optional. Leave a token empty and the agent simply won't use that source.

| Integration | Where to create the token | Permissions | Variable |
| --- | --- | --- | --- |
| Linear | Settings → Security & access → Personal API keys | Read | `LINEAR_API_KEY` |
| Sentry | Settings → Auth Tokens | `org:read`, `project:read`, `event:read` | `SENTRY_TOKEN` |
| GitHub | Settings → Developer settings → Fine-grained tokens | Contents, Issues, Metadata: read-only, on the repos you need | `GITHUB_TOKEN` |
| GitLab | User settings → Access tokens | `read_api`, `read_repository` | `GITLAB_TOKEN`, `GITLAB_HOST` |

GitHub repositories are checked out into the agent's sandbox automatically. GitLab projects are downloaded by the agent with your token when needed.

### 4. Google Drive (optional)

Drive lets the agent read your documents and lets the bot save each report as a Google Doc.

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and enable the **Google Drive API**.
2. Under **Google Auth Platform**, configure the consent screen (External, add yourself as a test user), then **publish the app to production**. Apps left in testing get refresh tokens that expire after 7 days.
3. Create an OAuth client of type **Desktop app**, and select **Use this client for an AI-powered agent**. Google's Drive MCP server requires it.
4. Put the client id and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then run:

   ```bash
   npm run google:auth
   ```

   Open the printed link and sign in. The script saves `GOOGLE_REFRESH_TOKEN` to `.dev.vars`.

The bot asks for read access to Drive and write access only to files it creates. Reports go to an **Ops Bot Reports** folder with one subfolder per client.

### 5. Cloudflare resources

```bash
npx wrangler login
npx wrangler d1 create ops-bot
npx wrangler r2 bucket create ops-bot-files
npx wrangler queues create ops-bot-jobs
npx wrangler vectorize create ops-bot-kb --dimensions=768 --metric=cosine
npx wrangler vectorize create-metadata-index ops-bot-kb --property-name=namespace --type=string
npx wrangler vectorize create-metadata-index ops-bot-kb --property-name=type --type=string
```

Copy the `database_id` printed by `d1 create` into `wrangler.jsonc`, then create the tables:

```bash
npm run db:migrate
```

### 6. Deploy

If your Cloudflare account has no `workers.dev` subdomain yet, pick one first in the Cloudflare dashboard under **Workers & Pages**.

1. Deploy once to get your Worker's URL:

   ```bash
   npm run deploy
   ```

2. Put that URL (for example `https://ops-bot.you.workers.dev`) in `PUBLIC_URL` in `wrangler.jsonc`.
3. Create the agent, its environment and its credential vault. This writes `AGENT_ID`, `ENVIRONMENT_ID` and `VAULT_ID` to `.dev.vars`:

   ```bash
   npm run agent:setup
   ```

4. Upload secrets, deploy again, and connect Telegram:

   ```bash
   npm run secrets:push
   npm run deploy
   npm run webhook:set
   ```

Send `/help` to your bot. It should answer.

Re-run `npm run agent:setup` and `npm run secrets:push` whenever you change a token, the agent prompt in `agents/investigator/`, or `config/mcp-servers.json`.

### 7. Add clients

Add clients in the dashboard (send `/dashboard` to the bot), or from Telegram:

```
/client add acme Acme Corp
/client set acme repos github:acme/api, gitlab:acme/web
/client set acme linear_teams ACME
/client set acme sentry acme/api
```

Or keep them in a file: copy `config/clients.example.json` to `config/clients.json` (git-ignored), edit it, then:

```bash
npm run clients:sync
```

and send `/client topics` in Telegram to create the topics.

You're ready: forward an issue into a client's topic and send `/investigate`.
