// Local setup wizard: `npm run setup`. Runs on 127.0.0.1 only and edits .dev.vars and wrangler.jsonc.
import { serve } from "@hono/node-server";
import { spawn } from "node:child_process";
import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { Child } from "hono/jsx";
import { Field } from "../../src/ui/components";
import { HTMX_JS } from "../../src/ui/htmx";
import { exchangeGoogleCode, googleAuthUrl } from "../google";
import { ensureDevVars, readVars, wranglerVars, writeVars } from "../lib";
import {
  checkAnthropic,
  checkGitHub,
  checkGitLab,
  checkLinear,
  checkSentry,
  checkTelegram,
  findOwnerId,
  type Check,
} from "./checks";
import { createResources, d1Configured, deploy, npmScript, whoami, type StepLog } from "./cloudflare";
import { Log, Result, Secret, Section, STEPS, Tested, wizardPage, type StepId, type StepState } from "./pages";

const PORT = Number(process.env.SETUP_PORT ?? 8788);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const KEY = crypto.randomUUID();
const GOOGLE_REDIRECT = `${ORIGIN}/google/callback`;
let googleState = "";

ensureDevVars();

const vars = () => readVars();
const randomSecret = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
const publicUrl = () => wranglerVars().PUBLIC_URL ?? "";
const deployed = () => Boolean(publicUrl() && !publicUrl().includes("YOUR_SUBDOMAIN"));

function stepState(): StepState {
  const v = vars();
  return {
    telegram: v.TELEGRAM_BOT_TOKEN && v.OWNER_TELEGRAM_ID ? "done" : "todo",
    claude: v.ANTHROPIC_API_KEY ? "done" : "todo",
    integrations: v.LINEAR_API_KEY || v.SENTRY_TOKEN || v.GITHUB_TOKEN || v.GITLAB_TOKEN ? "done" : "optional",
    google: v.GOOGLE_REFRESH_TOKEN ? "done" : "optional",
    cloudflare: d1Configured() ? "done" : "todo",
    deploy: deployed() && v.AGENT_ID ? "done" : "todo",
    done: "todo",
  };
}

// Fields each step may write, so a form can't set arbitrary keys.
const FIELDS: Partial<Record<StepId, string[]>> = {
  telegram: ["TELEGRAM_BOT_TOKEN", "OWNER_TELEGRAM_ID"],
  claude: ["ANTHROPIC_API_KEY"],
  integrations: ["LINEAR_API_KEY", "SENTRY_TOKEN", "GITHUB_TOKEN", "GITLAB_TOKEN", "GITLAB_HOST"],
  google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
};

const app = new Hono();

// Local-only guard: right host, a key from the terminal, and same-origin writes.
app.use(async (c, next) => {
  const host = c.req.header("host");
  if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) return c.text("Forbidden host", 403);
  if (c.req.path === "/assets/htmx.js") return next();
  if (c.req.query("key") === KEY) {
    setCookie(c, "setup_key", KEY, { httpOnly: true, sameSite: "Strict", path: "/" });
    return c.redirect("/", 302);
  }
  if (getCookie(c, "setup_key") !== KEY && c.req.path !== "/google/callback") {
    return c.text("Open the link printed in your terminal.", 401);
  }
  if (c.req.method === "POST" && c.req.header("origin") && !c.req.header("origin")!.endsWith(`:${PORT}`)) {
    return c.text("Cross-origin request blocked", 403);
  }
  await next();
});

app.get("/assets/htmx.js", (c) => c.body(HTMX_JS, 200, { "content-type": "text/javascript; charset=utf-8" }));

app.get("/", (c) => {
  const state = stepState();
  const first = STEPS.find((s) => state[s.id] === "todo") ?? STEPS.at(-1)!;
  return c.redirect(`/step/${first.id}`);
});

async function show(c: Context, step: StepId, body: Child) {
  const err = c.req.query("err");
  const ok = c.req.query("ok");
  return c.html(await wizardPage({ step, state: stepState(), flash: { ok: !err, message: err ?? ok ?? null }, body }));
}

// Step pages

app.get("/step/telegram", (c) => {
  const v = vars();
  return show(
    c,
    "telegram",
    <Section title="Create the bot">
      <ol class="steps-text">
        <li>
          In Telegram, message <a href="https://t.me/BotFather">@BotFather</a>, send <code>/newbot</code> and copy the token.
        </li>
        <li>In @BotFather, open your bot's settings and turn on topics for private chats.</li>
        <li>Send any message to your new bot, then use "Find my id" below.</li>
      </ol>
      <form method="post" action="/save/telegram" class="stack">
        <Tested check="telegram" fields={["TELEGRAM_BOT_TOKEN"]}>
          <Secret label="Bot token" name="TELEGRAM_BOT_TOKEN" saved={Boolean(v.TELEGRAM_BOT_TOKEN)} placeholder="123456:ABC..." />
        </Tested>
        <div class="inline">
          <label>
            Your Telegram user id
            <input id="owner" name="OWNER_TELEGRAM_ID" value={v.OWNER_TELEGRAM_ID ?? ""} placeholder="123456789" />
            <span class="hint">Only this user can use the bot and the dashboard.</span>
          </label>
          <div class="test">
            <button
              type="button"
              class="ghost"
              hx-post="/check/owner"
              hx-include="[name=TELEGRAM_BOT_TOKEN]"
              hx-target="#check-owner"
            >
              Find my id
            </button>
            <span id="check-owner" class="result" />
          </div>
        </div>
        <div>
          <button>Save</button>
        </div>
      </form>
    </Section>,
  );
});

app.get("/step/claude", (c) =>
  show(
    c,
    "claude",
    <Section title="API key">
      <p class="sub" style="margin:0 0 12px">
        Use a key from the Claude Console organization linked to your Max, Ultra or Team plan, so its monthly API credit pays for
        the bot. The bot never uses your Claude subscription.{" "}
        <a href="https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans">
          How to claim it
        </a>
      </p>
      <form method="post" action="/save/claude" class="stack">
        <Tested check="claude" fields={["ANTHROPIC_API_KEY"]}>
          <Secret
            label="Anthropic API key"
            name="ANTHROPIC_API_KEY"
            saved={Boolean(vars().ANTHROPIC_API_KEY)}
            placeholder="sk-ant-..."
          />
        </Tested>
        <div>
          <button>Save</button>
        </div>
      </form>
    </Section>,
  ),
);

app.get("/step/integrations", (c) => {
  const v = vars();
  return show(
    c,
    "integrations",
    <Section title="Read-only tokens">
      <p class="sub" style="margin:0 0 12px">
        Each one is optional. Leave it empty and the agent won't use that source. Give every token read access only.
      </p>
      <form method="post" action="/save/integrations" class="stack">
        <Tested check="linear" fields={["LINEAR_API_KEY"]}>
          <Secret
            label="Linear API key"
            name="LINEAR_API_KEY"
            saved={Boolean(v.LINEAR_API_KEY)}
            hint="Settings → Security & access → Personal API keys"
          />
        </Tested>
        <Tested check="sentry" fields={["SENTRY_TOKEN"]}>
          <Secret
            label="Sentry auth token"
            name="SENTRY_TOKEN"
            saved={Boolean(v.SENTRY_TOKEN)}
            hint="Scopes: org:read, project:read, event:read"
          />
        </Tested>
        <Tested check="github" fields={["GITHUB_TOKEN"]}>
          <Secret
            label="GitHub token"
            name="GITHUB_TOKEN"
            saved={Boolean(v.GITHUB_TOKEN)}
            hint="Fine-grained: Contents, Issues, Metadata read-only"
          />
        </Tested>
        <Secret
          label="GitLab token"
          name="GITLAB_TOKEN"
          saved={Boolean(v.GITLAB_TOKEN)}
          hint="Scopes: read_api, read_repository"
        />
        <Tested check="gitlab" fields={["GITLAB_TOKEN", "GITLAB_HOST"]}>
          <Field label="GitLab host" name="GITLAB_HOST" value={v.GITLAB_HOST ?? "gitlab.com"} />
        </Tested>
        <div>
          <button>Save</button>
        </div>
      </form>
    </Section>,
  );
});

app.get("/step/google", (c) => {
  const v = vars();
  return show(
    c,
    "google",
    <>
      <Section title="1. OAuth client">
        <ol class="steps-text">
          <li>
            In the <a href="https://console.cloud.google.com">Google Cloud console</a>, create a project and enable the Google
            Drive API.
          </li>
          <li>
            Configure the consent screen (External), then publish it to production. Testing apps get tokens that expire in 7 days.
          </li>
          <li>
            Create an OAuth client of type <b>Desktop app</b> and select <b>Use this client for an AI-powered agent</b>.
          </li>
        </ol>
        <form method="post" action="/save/google" class="stack">
          <Field label="Client id" name="GOOGLE_CLIENT_ID" value={v.GOOGLE_CLIENT_ID} />
          <Secret label="Client secret" name="GOOGLE_CLIENT_SECRET" saved={Boolean(v.GOOGLE_CLIENT_SECRET)} />
          <div>
            <button>Save</button>
          </div>
        </form>
      </Section>
      <Section title="2. Sign in">
        <p class="sub" style="margin:0 0 12px">
          The bot gets read access to Drive and write access only to files it creates.
        </p>
        {v.GOOGLE_CLIENT_ID && v.GOOGLE_CLIENT_SECRET ? (
          <a class="button" href="/google/start">
            {v.GOOGLE_REFRESH_TOKEN ? "Sign in again" : "Sign in with Google"}
          </a>
        ) : (
          <p class="muted">Save the client id and secret first.</p>
        )}
      </Section>
    </>,
  );
});

app.get("/step/cloudflare", async (c) => {
  const who = await whoami();
  return show(
    c,
    "cloudflare",
    <>
      <Section title="1. Log in">
        {who.ok ? (
          <Result ok message={`Wrangler is logged in (${who.account}).`} />
        ) : (
          <p style="margin:0">
            Run <code>npx wrangler login</code> in a terminal in this folder, then <a href="/step/cloudflare">check again</a>.
          </p>
        )}
      </Section>
      <Section title="2. Create resources">
        <p class="sub" style="margin:0 0 12px">
          Creates the D1 database, R2 bucket, queue and Vectorize index, then the database tables. Safe to run again.
        </p>
        <div class="row">
          <button hx-post="/run/resources" hx-target="#cf-log" disabled={!who.ok}>
            {d1Configured() ? "Run again" : "Create resources"}
          </button>
          {d1Configured() && <span class="result good">Resources exist.</span>}
        </div>
        <div id="cf-log" />
      </Section>
    </>,
  );
});

app.get("/step/deploy", (c) => {
  const s = stepState();
  const blockers = (["telegram", "claude", "cloudflare"] as const).filter((k) => s[k] !== "done");
  return show(
    c,
    "deploy",
    <Section title="Deploy and connect">
      {blockers.length ? (
        <p class="result bad">Finish these steps first: {blockers.join(", ")}.</p>
      ) : (
        <>
          <ol class="steps-text">
            <li>Deploy the Worker and save its URL.</li>
            <li>Create the agent, its environment and its credential vault.</li>
            <li>Upload secrets and deploy again.</li>
            <li>Point Telegram at the Worker.</li>
          </ol>
          <div class="row">
            <button hx-post="/run/all" hx-target="#deploy-log">
              {s.deploy === "done" ? "Apply changes" : "Deploy everything"}
            </button>
            {s.deploy === "done" && <span class="result good">Deployed to {publicUrl()}</span>}
          </div>
          <p class="small muted">
            Takes a minute or two. Run it again after changing tokens or the agent prompt. If your Cloudflare account has no
            workers.dev subdomain yet, pick one under Workers &amp; Pages first.
          </p>
          <div id="deploy-log" />
        </>
      )}
    </Section>,
  );
});

app.get("/step/done", async (c) => {
  const v = vars();
  const bot = v.TELEGRAM_BOT_TOKEN ? await checkTelegram(v.TELEGRAM_BOT_TOKEN).catch(() => null) : null;
  return show(
    c,
    "done",
    <Section title="You're set">
      <ol style="margin-top:0">
        <li>
          Open {bot?.username ? <a href={`https://t.me/${bot.username}`}>@{bot.username}</a> : "your bot"} and send{" "}
          <code>/help</code>.
        </li>
        <li>
          Send <code>/dashboard</code> to get a login link to the dashboard, and add your clients there.
        </li>
        <li>
          Forward an issue into a client's topic, then send <code>/investigate</code>.
        </li>
      </ol>
      <p class="small muted">
        Run <code>npm run setup</code> again any time to change tokens. Then use "Apply changes" on the Deploy step.
      </p>
    </Section>,
  );
});

// Saving

app.post("/save/:step", async (c) => {
  const step = c.req.param("step") as StepId;
  const allowed = FIELDS[step];
  if (!allowed) return c.notFound();
  const form = await c.req.formData();
  const updates: Record<string, string> = {};
  for (const key of allowed) {
    const value = String(form.get(key) ?? "").trim();
    if (value) updates[key] = value; // empty secret fields keep the saved value
  }
  if (step === "telegram") {
    const v = vars();
    if (!v.TELEGRAM_WEBHOOK_SECRET) updates.TELEGRAM_WEBHOOK_SECRET = randomSecret();
    if (!v.KB_MCP_SECRET) updates.KB_MCP_SECRET = randomSecret();
  }
  writeVars(updates);
  const index = STEPS.findIndex((s) => s.id === step);
  return c.redirect(`/step/${STEPS[index + 1]?.id ?? step}?ok=${encodeURIComponent("Saved.")}`, 303);
});

// Checks (htmx fragments)

const fragment = async (c: Context, node: Child) => c.html(String(await (<>{node}</>).toString()));
const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim() || vars()[key] || "";

app.post("/check/:name", async (c) => {
  const form = await c.req.formData();
  const checks: Record<string, () => Promise<Check>> = {
    telegram: () => checkTelegram(value(form, "TELEGRAM_BOT_TOKEN")),
    claude: () => checkAnthropic(value(form, "ANTHROPIC_API_KEY")),
    linear: () => checkLinear(value(form, "LINEAR_API_KEY")),
    sentry: () => checkSentry(value(form, "SENTRY_TOKEN")),
    github: () => checkGitHub(value(form, "GITHUB_TOKEN")),
    gitlab: () => checkGitLab(value(form, "GITLAB_TOKEN"), value(form, "GITLAB_HOST") || "gitlab.com"),
  };
  const name = c.req.param("name");

  if (name === "owner") {
    const r = await findOwnerId(value(form, "TELEGRAM_BOT_TOKEN")).catch((e: Error) => ({
      ok: false,
      message: e.message,
      id: undefined,
    }));
    return fragment(
      c,
      <>
        <Result ok={r.ok} message={r.message} />
        {r.id && <input id="owner" name="OWNER_TELEGRAM_ID" value={String(r.id)} hx-swap-oob="true" />}
      </>,
    );
  }

  const check = checks[name];
  if (!check) return c.notFound();
  const r = await check().catch((e: Error) => ({ ok: false, message: e.message }));
  return fragment(c, <Result ok={r.ok} message={r.message} />);
});

// Long-running steps

app.post("/run/resources", async (c) => {
  const r = await createResources();
  return fragment(c, <Log ok={r.ok} log={r.log} />);
});

app.post("/run/all", async (c) => {
  const steps: [string, () => Promise<StepLog>][] = [
    ["Deploy", deploy],
    ["Create the agent", () => npmScript("agent:setup")],
    ["Upload secrets", () => npmScript("secrets:push")],
    ["Deploy with secrets", deploy],
    ["Connect Telegram", () => npmScript("webhook:set")],
  ];
  const lines: string[] = [];
  for (const [label, fn] of steps) {
    const r = await fn();
    lines.push(`── ${label}\n${r.log}`);
    if (!r.ok) return fragment(c, <Log ok={false} log={lines.join("\n\n")} />);
  }
  return fragment(c, <Log ok log={`${lines.join("\n\n")}\n\nOpen your bot in Telegram and send /help.`} />);
});

// Google sign-in

app.get("/google/start", (c) => {
  const v = vars();
  googleState = crypto.randomUUID();
  return c.redirect(googleAuthUrl(v.GOOGLE_CLIENT_ID!, GOOGLE_REDIRECT, googleState));
});

app.get("/google/callback", async (c) => {
  const code = c.req.query("code");
  if (!googleState || c.req.query("state") !== googleState || !code) {
    return c.redirect(`/step/google?err=${encodeURIComponent(c.req.query("error") ?? "Sign-in was cancelled or expired.")}`);
  }
  googleState = "";
  try {
    const v = vars();
    const refreshToken = await exchangeGoogleCode({
      code,
      clientId: v.GOOGLE_CLIENT_ID!,
      clientSecret: v.GOOGLE_CLIENT_SECRET!,
      redirectUri: GOOGLE_REDIRECT,
    });
    writeVars({ GOOGLE_REFRESH_TOKEN: refreshToken });
    return c.redirect(`/step/google?ok=${encodeURIComponent("Google Drive connected.")}`);
  } catch (e) {
    return c.redirect(`/step/google?err=${encodeURIComponent((e as Error).message)}`);
  }
});

serve({ fetch: app.fetch, hostname: "127.0.0.1", port: PORT }, () => {
  const url = `${ORIGIN}/?key=${KEY}`;
  console.log(`\nops-bot setup is running. Open:\n\n  ${url}\n\nPress Ctrl+C to stop.\n`);
  const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
  spawn(opener, [url], { stdio: "ignore", detached: true })
    .on("error", () => undefined)
    .unref();
});
