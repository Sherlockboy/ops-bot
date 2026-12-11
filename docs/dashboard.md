# Dashboard

The dashboard runs inside the bot's Worker at `/admin`. Use it for anything that is easier on a big screen than in Telegram.

## Logging in

During first-time setup, log in with the `APP_SECRET` you chose when deploying. Once you connect your Telegram account, that password stops working, and you log in like this:

1. Send `/dashboard` to your bot.
2. Open the link it sends. The link works once and expires after 10 minutes.
3. Press **Continue**. You stay logged in for 7 days on that browser.

Only the bot's owner can request a link, so only the owner can log in. There is no password to manage.

## Pages

| Page | What you can do |
| --- | --- |
| Overview | Credit used this cycle, open cases, running investigations, which integrations are on |
| Clients | Add clients (their Telegram topic is created for you), edit repos, Linear teams, Sentry projects, senders and context, deactivate a client |
| Cases | Filter cases by client and status, read every item and the latest report, start or stop an investigation, close or purge a case |
| Knowledge base | Search by meaning, browse by client and type, add notes, delete items |
| Usage | Spend by kind, every run with its cost, live agent sessions with a Stop button, and a button to run session cleanup now |
| Settings | The setup steps: tokens with Test buttons, Telegram connection, Google sign-in, and **Apply changes** for the agent |

Investigations started from the dashboard post their progress and report in the client's Telegram topic, the same as `/investigate`.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `G` then `O` | Overview |
| `G` then `L` | Clients |
| `G` then `C` | Cases |
| `G` then `K` | Knowledge base |
| `G` then `U` | Usage |
| `G` then `S` | Settings |
| `/` | Focus the search box |

The dashboard follows your system's light or dark setting.

## Security

- The session cookie is signed, `HttpOnly`, `Secure` and limited to `/admin`.
- Requests that change data must come from the dashboard's own origin.
- Files and reports from R2 are served only to a logged-in owner.
- Saved tokens are never shown again. Settings only says "Saved", and an empty field keeps the saved value.
- Tokens entered in Settings are stored encrypted (see [configuration](configuration.md#secrets)).
