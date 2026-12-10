# AGENTS.md

Guidance for AI coding agents and contributors working on this repo. Read it before changing code.

## What this is

A Telegram bot on Cloudflare Workers. It collects client issues into cases, investigates them with Claude Managed Agents, and answers questions with the Messages API MCP connector. It is a template: anyone should be able to deploy it with their own accounts.

Stack: TypeScript, Cloudflare Workers (D1, R2, Queues, Durable Objects, Vectorize, Workers AI, Cron), grammY, `@anthropic-ai/sdk`, Vitest.

## Commands

```bash
npm install
npm run typecheck   # tsc, must pass
npm test            # vitest, must pass
npm run dev         # wrangler dev (needs .dev.vars)
npx wrangler deploy --dry-run --outdir /tmp/ops-bot-dist   # check the bundle builds
```

Run `typecheck` and `test` before every commit. CI runs both.

## Layout

| Path | Purpose |
| --- | --- |
| `src/index.ts` | Entry points: `fetch` (webhook, `/mcp`, `/health`), `queue`, `scheduled` |
| `src/bot.ts` | grammY bot: owner check, client routing, message intake, button callbacks |
| `src/commands/` | Command handlers, one file per group |
| `src/agent-run.ts` | Durable Object that owns one Managed Agents session until it is deleted |
| `src/kb-mcp.ts` | Knowledge base MCP tools |
| `src/lib/` | Pure helpers and service clients (D1, Telegram, Claude, Google, KB, MCP server) |
| `agents/investigator/` | Agent system prompt and the `investigation-report` skill |
| `config/` | `mcp-servers.json` and the example client file |
| `scripts/` | Setup scripts run with `tsx` on the developer's machine |
| `migrations/` | D1 schema, applied in order |
| `docs/` | User docs: setup, configuration, architecture |

## Rules that must not break

These are the product's promises. A change that weakens one needs an explicit decision from the maintainer.

1. **API credits only.** All Claude calls use `ANTHROPIC_API_KEY`. Never add a Claude Code OAuth token, `claude -p` with a subscription login, or anything that draws on a Claude subscription.
2. **Sessions are deleted.** Every Managed Agents session is deleted within `SESSION_DELETE_MINUTES` (default 60). Keep all three layers: delete after the report, the hard-deadline alarm in `AgentRun`, and the hourly cron in `src/cron.ts`. Sessions are tagged `metadata.app = "ops-bot"`; cleanup must only touch tagged sessions.
3. **Read-only access.** Agents and `/ask` only read external systems. Don't add tools or prompts that write to Linear, Sentry, GitHub, GitLab or Drive. The one exception is the bot itself saving reports to Drive folders it created (`drive.file` scope).
4. **Owner only.** The webhook rejects requests without the secret header and drops updates from anyone except `OWNER_TELEGRAM_ID` before storing them. `bot.ts` checks again.
5. **Forwarded content is untrusted.** Case items go into prompts inside `<case_items>` with an instruction not to follow them. Keep that wrapping for any new user-supplied content.
6. **Free tier fits.** The webhook does no slow work: it stores the update, enqueues it and returns. Long work runs in the queue consumer or a Durable Object alarm. Don't use KV for per-message state (1,000 writes/day on the free plan).
7. **Optional integrations stay optional.** A missing token turns its integration off (`enabledMcpServers`, `googleEnabled`). Never make Linear, Sentry, GitHub, GitLab or Google required.
8. **No personal data in the repo.** No real client names, tokens, ids or chat contents in code, tests, fixtures or docs. Use the fictional "Acme" example. `.dev.vars`, `config/clients.json` and `.agent-state.json` are git-ignored and must stay that way.

## Conventions

- **TypeScript:** strict mode, `noUncheckedIndexedAccess`. No `any` in `src/`. Prefer small pure functions in `src/lib/` so they can be unit-tested without Workers APIs.
- **Testability:** modules imported by tests must not import `cloudflare:workers`. Put logic in `src/lib/` and keep `agent-run.ts` thin.
- **Imports:** scripts may import from `src/lib/` (they run under `tsx` in Node), so keep those modules free of Workers-only globals at import time.
- **SDK first:** use `@anthropic-ai/sdk` for Claude APIs, not hand-written `fetch`. Let `tsc` check request shapes against the SDK types.
- **Errors:** user-facing failures go back to Telegram as one short line starting with ❌. Log details with `console.error`.
- **Telegram text:** plain text, no parse mode. Long text goes through `splitMessage`; topic sends fall back to the main chat (see `send`).
- **Money:** Managed Agents cost comes from `session.usage.list_cost` (cents as a string). Messages API cost is estimated with `src/lib/pricing.ts`; update its table when prices change. Every paid call writes a row to `runs`.
- **Database:** change the schema only with a new numbered file in `migrations/`. Never edit an applied migration.

## Common changes

**Add a command.** Add a handler in `src/commands/`, register it in `src/bot.ts`, add it to `COMMANDS` in `src/commands/help.ts` (this also feeds Telegram's command menu), and add a row to the commands table in `README.md`.

**Add an MCP integration.** Add an entry to `config/mcp-servers.json` with a bearer-token secret, add the secret to `.dev.vars.example` and `src/env.ts`, mention it in `docs/setup.md`, then re-run `npm run agent:setup`. Use a read-only token.

**Change the agent's behaviour.** Edit `agents/investigator/system.md` or the skill in `agents/investigator/skills/`. Keep the report path `/mnt/session/outputs/report.md` in sync with `REPORT_PATH` in `src/lib/brief.ts`.

**Add a setting.** Add it to `vars` in `wrangler.jsonc`, to `Env` in `src/env.ts`, and to the variables table in `docs/configuration.md`.

## Documentation

Docs are part of the product. Keep them short, plain and current.

- Update `README.md` and `docs/` in the same change as the code they describe.
- One idea per sentence; tables for reference; numbered steps for procedures.
- No marketing language and no internal history ("we used to…").

## Verifying API details

Managed Agents and the MCP connector are beta APIs and change. Before relying on an endpoint, field or beta header, check the SDK types in `node_modules/@anthropic-ai/sdk/resources/beta/` and the docs at https://platform.claude.com/docs. Don't guess shapes from memory.
