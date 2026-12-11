# ops-bot

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Sherlockboy/ops-bot)

A Telegram bot for engineers who work with several clients. Forward a bug report or a CEO request, and a Claude agent investigates it: it checks your tickets, error logs, knowledge base and code, then sends back a short `report.md` you can hand to your coding agent.

It runs on the Cloudflare Workers free tier and uses only Claude API credits, such as the monthly credit included with Claude Max, Ultra and Team plans. It never uses your Claude subscription limits.

## What it does

- **Collects cases.** Each client gets its own Telegram topic. Text, forwards, voice notes (transcribed), screenshots (read) and files you post there go into that client's open case.
- **Investigates.** `/investigate` starts a [Claude Managed Agents](https://platform.claude.com/docs/en/managed-agents/overview) session. The agent searches Linear, Sentry, GitHub or GitLab code, Google Drive and your knowledge base, then writes a report with evidence, likely cause and a plan.
- **Answers questions.** `/ask` answers from the same sources in under a minute, ready to forward to a CEO or a teammate.
- **Remembers.** Reports, notes and saved answers go into a searchable knowledge base that the agent uses next time.
- **Has a dashboard.** Manage clients, cases, reports, the knowledge base and spend in the browser. Log in with a one-time link from the bot.

Everything the agent can reach is read-only, and every agent session is deleted within an hour.

## How it works

```mermaid
flowchart LR
  TG[Telegram<br/>one topic per client] --> W
  subgraph W[Cloudflare Worker]
    direction TB
    I[Webhook] --> Q[Queue consumer]
    Q --> R[AgentRun<br/>Durable Object]
    KB[/mcp<br/>knowledge base/]
    D[/admin<br/>dashboard/]
  end
  Q -- /ask --> M[Messages API<br/>+ MCP connector]
  R -- /investigate --> A[Managed Agents<br/>session]
  M & A --> S[(Linear · Sentry · GitHub<br/>Drive · knowledge base)]
```

See [docs/architecture.md](docs/architecture.md) for the details.

## Get started

You need a Cloudflare account, a Telegram account, and a Claude Console API key with credit.

1. Press **Deploy to Cloudflare** above. Choose an `APP_SECRET` password when asked.
2. Open `https://<your-worker>.workers.dev/admin` and enter that password.
3. Follow the setup: paste your bot token, connect Telegram, claim the bot as its owner, paste your Claude key, add any integrations, and press **Create agent**.

It takes about 15 minutes, all in the browser. Prefer the terminal? `npm run setup` does the same from a clone of the repo. [docs/setup.md](docs/setup.md) covers both, and how to do each step by hand.

## Commands

| Command | What it does |
| --- | --- |
| *any message* | Adds it to the client's open case |
| `/case` | Shows the open case. Also `new [title]`, `list`, `close`, `purge` |
| `/investigate` | Runs the investigator. `deep` uses a stronger model; any other text is passed as a hint |
| `/ask <question>` | Answers from your sources. Reply `/ask` to a forwarded message to use it as the question |
| `/note <text>` | Saves a note for this client. `/note personal <text>` saves it for yourself |
| `/kb <query>` | Searches the knowledge base |
| `/status`, `/stop` | Shows or stops running investigations |
| `/client` | Adds and configures clients |
| `/usage` | Shows credit spent this cycle |
| `/dashboard` | Sends a one-time login link to the dashboard |

## Cost

Cloudflare stays within the free tier for one person. Claude usage is billed to your API credit. As a rough guide, an investigation with Sonnet costs $0.50–1.50, and a question costs $0.02–0.10. `/usage` tracks spend, and the bot warns you at 70% and 90% of your monthly credit.

## Documentation

- [Setup](docs/setup.md): the setup wizard, and every step by hand
- [Dashboard](docs/dashboard.md): what you can manage in the browser
- [Configuration](docs/configuration.md): clients, integrations, models and limits
- [Architecture](docs/architecture.md): how messages, agents and data flow

## License

[MIT](LICENSE)
