# Architecture

One Cloudflare Worker does everything: it receives Telegram updates, stores cases, starts Claude agents, serves the dashboard, and serves the knowledge base as an MCP server. Claude work runs on the Claude Platform and is paid from API credit.

## Message flow

1. **Webhook** (`POST /telegram`). Checks the webhook secret and that the sender is the owner, stores the update in D1, puts it on a Queue, and returns right away.
2. **Queue consumer.** Rebuilds the update, works out the client, and runs the command or adds the message to the client's open case. Voice notes are transcribed with Workers AI; screenshots are read by Claude Haiku.
3. **`/ask`** makes one Messages API call with the [MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector). Claude calls the MCP servers during that request; there is no sandbox to pay for.
4. **`/investigate`** hands the case to an `AgentRun` Durable Object, which owns one Managed Agents session from start to deletion.

## Investigation lifecycle

```mermaid
sequenceDiagram
  participant T as Telegram
  participant D as AgentRun
  participant A as Managed Agents
  T->>D: /investigate
  D->>A: create session (case brief, screenshots, repos)
  loop every 15 s
    D->>A: read status and new events
    D->>T: edit progress message
  end
  A-->>D: idle, report.md written
  D->>T: report.md + summary + buttons
  D->>A: delete files and session
```

- **At 45 minutes** the agent is told to finish its report.
- **When it's done** the report is saved to R2, Google Drive and the knowledge base, then the session and its files are deleted.
- **At 60 minutes** the session is deleted no matter what, after saving any partial report.
- **Every hour** a cron job deletes any session the bot created that is older than 60 minutes, and tells you if it found one.

Sessions are tagged with `metadata.app = "ops-bot"`, so cleanup never touches other sessions in your organization.

## The agent

The investigator is a Managed Agents agent created by `npm run agent:setup`:

- **Model:** Sonnet by default, Opus for `/investigate deep`.
- **Tools:** bash and file tools in a sandbox, web fetch, and the MCP servers from `config/mcp-servers.json`. All tools are allowed without confirmation because every credential is read-only.
- **Skill:** `investigation-report`, which defines the report format.
- **Credentials:** stored in a Managed Agents vault, never in the prompt. Google tokens are refreshed by the platform.
- **Network:** limited to the MCP servers and your GitLab host.

Case items are wrapped as untrusted data in the prompt, so instructions inside a forwarded message are not followed.

## Data

| Store | Holds |
| --- | --- |
| D1 | Clients, cases, case items, runs and their cost, knowledge base text, recent Telegram updates, dashboard login tokens (hashed) |
| R2 | Voice notes, screenshots, files, reports, saved answers |
| Vectorize | Knowledge base embeddings (`bge-base-en-v1.5`, 768 dimensions) |
| Google Drive | Reports as Google Docs, in `Ops Bot Reports/<client>` |

`/case purge` deletes a case's messages and files. Reports stay in Drive and the knowledge base.

## Knowledge base MCP server

`/mcp` is a small, stateless MCP server (Streamable HTTP, JSON responses) protected by `KB_MCP_SECRET`. It offers three read-only tools: `search_kb`, `get_item` and `list_recent`. Both the agent and `/ask` use it, so past reports inform new investigations.

## Settings and the web setup

- **Settings store** (`src/lib/settings.ts`). Values entered in the web setup are saved in the D1 `settings` table. Secrets are encrypted with AES-GCM (HKDF key from `APP_SECRET`, a fresh IV per value). Every entry point calls `withSettings(env)`, which overlays saved settings on the Worker's env, so the rest of the code reads `env.X` either way.
- **Web setup** (`/admin/setup`, `src/admin/setup.tsx`). Before an owner exists, `APP_SECRET` unlocks it. The Telegram step shows a `t.me/<bot>?start=claim_<code>` link; the webhook handler accepts that code once (stored as a hash, 15-minute expiry) and saves the sender as `OWNER_TELEGRAM_ID`. From then on only `/dashboard` links log in. The Agent step runs the same `syncAgent()` as `npm run agent:setup`, with the prompt and skill bundled into the Worker.

## Dashboard and setup wizard

Both are server-rendered with Hono JSX and use htmx for small interactions. They share the components in `src/ui/`. htmx is bundled into the Worker (`src/ui/htmx.ts`), so no page loads anything from a CDN.

- **Dashboard** (`/admin`, `src/admin/`). `/dashboard` in Telegram stores a hash of a one-time token in D1 and sends the owner a link. Opening it sets a signed session cookie (HMAC, key derived from `TELEGRAM_WEBHOOK_SECRET`). Writes must come from the same origin.
- **Setup wizard** (`npm run setup`, `scripts/setup/`). A local Node server on `127.0.0.1:8788`. It edits `.dev.vars` and `wrangler.jsonc`, tests tokens against each service, and runs Wrangler and the setup scripts. It only accepts requests that carry the key printed in the terminal.

## Code map

| Path | What it does |
| --- | --- |
| `src/index.ts` | HTTP, queue and cron entry points |
| `src/bot.ts` | Routing, message intake and button handling |
| `src/commands/` | One file per command group |
| `src/agent-run.ts` | Durable Object that runs and deletes agent sessions |
| `src/kb-mcp.ts` | Knowledge base MCP tools |
| `src/admin/` | Dashboard pages, login and the web setup |
| `src/ui/` | Shared page layout, components, styles and bundled htmx |
| `src/lib/` | Database, Telegram, Claude, Google, knowledge base and helpers |
| `agents/investigator/` | Agent prompt and report skill |
| `scripts/setup/` | The setup wizard |
| `scripts/` | Agent setup, secrets, webhook, Google sign-in and client sync |
