# Configuration

## Clients

Each client is a row in the `clients` table. Manage them in the [dashboard](dashboard.md), with `/client` in Telegram, or with `npm run clients:sync` from `config/clients.json`.

| Field | Example | Used for |
| --- | --- | --- |
| `slug` | `acme` | `#acme` routing, knowledge base namespace |
| `name` | `Acme Corp` | Topic name, messages, reports |
| `linear_teams` | `ACME` | Where the agent looks for tickets |
| `sentry` | `acme/api` | Which Sentry projects (`org/project`) to search |
| `repos` | `github:acme/api`, `gitlab:acme/web` | Code the agent reads |
| `drive_folder` | Google Drive folder id | Documents the agent should search first |
| `senders` | `Jane Doe`, `@acme_cto` | Routes forwarded messages from these people to this client |
| `context` | Stack, domain terms | Added to every prompt for this client |

### Routing

A message goes to the first match of:

1. A `#slug` hashtag in the text.
2. The client topic it was posted in.
3. The forwarded sender, matched against `senders`.

If nothing matches, the bot asks you to pick a client.

## Integrations

`config/mcp-servers.json` lists the MCP servers the agent and `/ask` can use. A server is turned on only when its secret is set in `.dev.vars`.

```json
{ "name": "linear", "url": "https://mcp.linear.app/mcp", "auth": { "type": "bearer", "secret": "LINEAR_API_KEY" } }
```

To add a server, add an entry with a bearer token secret, add the secret to `.dev.vars`, then run `npm run agent:setup` and `npm run secrets:push`. The `kb` entry is the bot's own knowledge base, served at `/mcp`.

## Agent

| File | What it controls |
| --- | --- |
| `agents/investigator/system.md` | How the investigator works and which sources it checks |
| `agents/investigator/skills/investigation-report/SKILL.md` | The report template and checklist |

Run `npm run agent:setup` after editing either file. Set `INVESTIGATOR_MODEL` when running it to change the default model (default `claude-sonnet-5-5`).

## Variables

Set in `wrangler.jsonc` under `vars`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PUBLIC_URL` | | Your Worker's URL |
| `MODEL_ASK` | `claude-sonnet-5-5` | Model for `/ask` |
| `MODEL_FAST` | `claude-haiku-5-5` | Model that reads screenshots |
| `MODEL_DEEP` | `claude-opus-5-5` | Model for `/investigate deep` |
| `SESSION_MAX_MINUTES` | `45` | After this, the agent is told to finish its report |
| `SESSION_DELETE_MINUTES` | `60` | Sessions are deleted by this age at the latest |
| `SESSION_BUDGET_USD` | `5` | Spending cap per investigation |
| `MONTHLY_CREDIT_USD` | `100` | Your monthly credit, for `/usage` and alerts |
| `CREDIT_CYCLE_DAY` | `1` | Day of the month your credit renews |

## Secrets

Kept in `.dev.vars` and uploaded with `npm run secrets:push`. `npm run setup` edits them for you. See `.dev.vars.example` for the full list.
