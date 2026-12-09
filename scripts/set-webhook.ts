// Points the Telegram bot at the deployed Worker and registers the command menu.
import { COMMANDS } from "../src/commands/help";
import { fail, ok, readVars, requireVars, wranglerVars } from "./lib";

const vars = { ...wranglerVars(), ...readVars() };
requireVars(vars, "TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET", "PUBLIC_URL");
if (vars.PUBLIC_URL!.includes("YOUR_SUBDOMAIN")) fail("Set PUBLIC_URL in wrangler.jsonc to your Worker's URL.");

async function call(method: string, body: unknown) {
  const res = await fetch(`https://api.telegram.org/bot${vars.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { ok: boolean; description?: string };
  if (!data.ok) fail(`${method}: ${data.description}`);
}

await call("setWebhook", {
  url: `${vars.PUBLIC_URL!.replace(/\/$/, "")}/telegram`,
  secret_token: vars.TELEGRAM_WEBHOOK_SECRET,
  allowed_updates: ["message", "callback_query"],
  drop_pending_updates: true,
});
ok("Webhook set");

await call("setMyCommands", { commands: COMMANDS });
ok("Command menu set");
