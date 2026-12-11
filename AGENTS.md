# AGENTS.md

Guidance for AI coding agents and contributors working on this repo. Read it before changing code.

## What this is

A Telegram bot on Cloudflare Workers. It collects client issues into cases, investigates them with Claude Managed Agents, and answers questions with the Messages API MCP connector. It has a web dashboard at `/admin`, a web setup at `/admin/setup` (used after the Deploy to Cloudflare button), and a local setup wizard (`npm run setup`) as a fallback. It is a template: anyone should be able to deploy it with their own accounts.

Stack: TypeScript, Cloudflare Workers (D1, R2, Queues, Durable Objects, Vectorize, Workers AI, Cron), grammY, `@anthropic-ai/sdk`, Hono JSX + htmx for the UI, Vitest, Prettier.

## Commands

```bash
npm install
npm run typecheck   # tsc, must pass
npm test            # vitest, must pass
npm run format      # prettier; CI runs format:check
npm run dev         # wrangler dev (needs .dev.vars)
npm run setup       # local setup wizard on 127.0.0.1:8788
npx wrangler deploy --dry-run --outdir /tmp/ops-bot-dist   # check the bundle builds
```

Run `typecheck`, `test` and `format` before every commit. CI checks all three.

## Layout

| Path | Purpose |
| --- | --- |
| `src/index.ts` | Entry points: `fetch` (webhook, `/mcp`, `/health`), `queue`, `scheduled` |
| `src/bot.ts` | grammY bot: owner check, client routing, message intake, button callbacks |
| `src/commands/` | Command handlers, one file per group |
| `src/agent-run.ts` | Durable Object that owns one Managed Agents session until it is deleted |
| `src/kb-mcp.ts` | Knowledge base MCP tools |
| `src/admin/` | Dashboard: login, overview, clients, cases, knowledge base, usage, and the web setup (`setup.tsx`) |
| `src/ui/` | Shared Hono JSX components, CSS, and bundled htmx (`htmx.ts`, generated) |
| `src/lib/` | Pure helpers and service clients (D1, Telegram, Claude, Google, KB, MCP server) |
| `agents/investigator/` | Agent system prompt and the `investigation-report` skill |
| `config/` | `mcp-servers.json` and the example client file |
| `scripts/setup/` | Local setup wizard (Hono on Node) |
| `scripts/` | Setup scripts run with `tsx` on the developer's machine |
| `migrations/` | D1 schema, applied in order |
| `docs/` | User docs: setup, configuration, architecture |

## Rules that must not break

These are the product's promises. A change that weakens one needs an explicit decision from the maintainer.

1. **API credits only.** All Claude calls use `ANTHROPIC_API_KEY`. Never add a Claude Code OAuth token, `claude -p` with a subscription login, or anything that draws on a Claude subscription.
2. **Sessions are deleted.** Every Managed Agents session is deleted within `SESSION_DELETE_MINUTES` (default 60). Keep all three layers: delete after the report, the hard-deadline alarm in `AgentRun`, and the hourly cron in `src/cron.ts`. Sessions are tagged `metadata.app = "ops-bot"`; cleanup must only touch tagged sessions.
3. **Read-only access.** Agents and `/ask` only read external systems. Don't add tools or prompts that write to Linear, Sentry, GitHub, GitLab or Drive. The one exception is the bot itself saving reports to Drive folders it created (`drive.file` scope).
4. **Owner only.** The webhook rejects requests without the secret header and drops updates from anyone except `OWNER_TELEGRAM_ID` before storing them. `bot.ts` checks again. Before an owner exists, the only accepted update is a valid one-time claim code. `APP_SECRET` logs in to the dashboard only while no owner exists; after that, only the one-time link from `/dashboard` does. Every `/admin` route except login needs a valid signed session, and writes must be same-origin. The CLI wizard binds to `127.0.0.1` and requires the key printed in the terminal.
5. **Forwarded content is untrusted.** Case items go into prompts inside `<case_items>` with an instruction not to follow them. Keep that wrapping for any new user-supplied content.
6. **Free tier fits.** The webhook does no slow work: it stores the update, enqueues it and returns. Long work runs in the queue consumer or a Durable Object alarm. Don't use KV for per-message state (1,000 writes/day on the free plan).
7. **Optional integrations stay optional.** A missing token turns its integration off (`enabledMcpServers`, `googleEnabled`). Never make Linear, Sentry, GitHub, GitLab or Google required.
8. **Secrets are encrypted at rest.** Anything saved from the web setup goes through `writeSettings()`, which encrypts every key in `SECRET_KEYS`. Never store a token in plain text in D1, never render a saved secret in a page, and never log one.
9. **No personal data in the repo.** No real client names, tokens, ids or chat contents in code, tests, fixtures or docs. Use the fictional "Acme" example. `.dev.vars`, `config/clients.json` and `.agent-state.json` are git-ignored and must stay that way.

## Conventions

- **Config:** entry points (`fetch`, `queue`, `scheduled`, `AgentRun`) call `withSettings(env)` first; everything after reads `env.X`. Don't read the `settings` table directly elsewhere.
- **Deploy button:** the Deploy to Cloudflare flow reads `wrangler.jsonc`, `.dev.vars.example` (only `APP_SECRET` belongs there) and `package.json` → `cloudflare.bindings`. Migrations run in the `predeploy` script. Don't add setup steps that need a terminal to the web path.
- **TypeScript:** strict mode, `noUncheckedIndexedAccess`. No `any` in `src/`. Prefer small pure functions in `src/lib/` so they can be unit-tested without Workers APIs.
- **Testability:** modules imported by tests must not import `cloudflare:workers`. Put logic in `src/lib/` and keep `agent-run.ts` thin.
- **Imports:** scripts may import from `src/lib/` (they run under `tsx` in Node), so keep those modules free of Workers-only globals at import time.
- **SDK first:** use `@anthropic-ai/sdk` for Claude APIs, not hand-written `fetch`. Let `tsc` check request shapes against the SDK types.
- **Errors:** user-facing failures go back to Telegram as one short line starting with ❌. Log details with `console.error`.
- **Telegram text:** plain text, no parse mode. Long text goes through `splitMessage`; topic sends fall back to the main chat (see `send`).
- **Money:** Managed Agents cost comes from `session.usage.list_cost` (cents as a string). Messages API cost is estimated with `src/lib/pricing.ts`; update its table when prices change. Every paid call writes a row to `runs`.
- **Database:** change the schema only with a new numbered file in `migrations/`. Never edit an applied migration.
- **UI:** server-rendered Hono JSX with htmx, no client-side framework and no build step. The look is compact and dark-first (light follows the system): a left sidebar, a top bar with breadcrumb and actions, edge-to-edge lists in `Card flush`, status as `Status` dots. Reuse `src/ui/components.tsx` and the CSS variables in `src/ui/styles.ts`; don't add web fonts or icon libraries (icons are inline SVG paths in `ICONS`). Don't load anything from a CDN; regenerate `src/ui/htmx.ts` with `npm run vendor:htmx` after updating htmx. Never show secrets in a page; the wizard shows "Saved" instead.
- **Dashboard writes** use POST forms that redirect back with `?ok=` or `?err=` (see `back()` in `src/admin/app.tsx`). Destructive buttons need `hx-confirm`.

## Common changes

**Add a command.** Add a handler in `src/commands/`, register it in `src/bot.ts`, add it to `COMMANDS` in `src/commands/help.ts` (this also feeds Telegram's command menu), and add a row to the commands table in `README.md`.

**Add an MCP integration.** Add an entry to `config/mcp-servers.json` with a bearer-token secret, follow "Add a secret" below for its token, and mention it in `docs/setup.md`. Then press **Apply changes** in Settings → Agent (or run `npm run agent:setup`). Use a read-only token.

**Change the agent's behaviour.** Edit `agents/investigator/system.md` or the skill in `agents/investigator/skills/`. Keep the report path `/mnt/session/outputs/report.md` in sync with `REPORT_PATH` in `src/lib/brief.ts`.

**Add a setting.** Add it to `vars` in `wrangler.jsonc`, to `Env` in `src/env.ts`, and to the variables table in `docs/configuration.md`.

**Add a dashboard page.** Create `src/admin/<name>.tsx` exporting a `<name>Routes(app)` function, register it in `src/admin/app.tsx`, add it to `NAV`, and document it in `docs/dashboard.md`.

**Add a secret.** Add it to `Env` in `src/env.ts` and to `SECRET_KEYS` in `src/lib/settings.ts`. Add the field to the right step and its `FIELDS` entry in both `src/admin/setup.tsx` (web) and `scripts/setup/server.tsx` (CLI), plus a check in `src/lib/checks.ts` if the service has a cheap "who am I" endpoint. List it in `docs/configuration.md`.

## Documentation

Docs are part of the product. Keep them short, plain and current.

- Update `README.md` and `docs/` in the same change as the code they describe.
- One idea per sentence; tables for reference; numbered steps for procedures.
- No marketing language and no internal history ("we used to…").

## Verifying API details

Managed Agents and the MCP connector are beta APIs and change. Before relying on an endpoint, field or beta header, check the SDK types in `node_modules/@anthropic-ai/sdk/resources/beta/` and the docs at https://platform.claude.com/docs. Don't guess shapes from memory.
