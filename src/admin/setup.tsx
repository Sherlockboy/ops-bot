// Web setup at /admin/setup: everything after "Deploy to Cloudflare" happens here.
// Before an owner exists it's unlocked with APP_SECRET; afterwards it's the dashboard's Settings page.
import type { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Child } from "hono/jsx";
import { COMMANDS } from "../commands/help";
import type { Env } from "../env";
import { DEFAULT_INVESTIGATOR_MODEL, syncAgent, type AgentState } from "../lib/agent-setup";
import { checkAnthropic, checkGitHub, checkGitLab, checkLinear, checkSentry, checkTelegram, type Check } from "../lib/checks";
import { exchangeGoogleCode, googleAuthUrl } from "../lib/google-oauth";
import { randomToken, sha256 } from "../lib/session";
import { writeSettings, type SettingKey } from "../lib/settings";
import { telegram } from "../lib/telegram";
import { Badge, Card, Field, Flash } from "../ui/components";
import { Log, Result, Secret, Tested } from "../ui/forms";
import { back, flashOf, render, type AdminContext, type AdminEnv } from "./app";
import { AGENT_SKILL_FILES, AGENT_SYSTEM } from "./setup-assets";

const STEPS = [
  { id: "telegram", title: "Telegram bot" },
  { id: "claude", title: "Claude API" },
  { id: "integrations", title: "Integrations" },
  { id: "google", title: "Google Drive" },
  { id: "agent", title: "Agent" },
] as const;
type StepId = (typeof STEPS)[number]["id"];
type StepStatus = "done" | "todo" | "optional";

const CHECK_BASE = "/admin/setup/check";
const CLAIM_TTL_MS = 15 * 60_000;

// Fields each step may save, so a form can't set other keys.
const FIELDS: Partial<Record<StepId, SettingKey[]>> = {
  telegram: ["TELEGRAM_BOT_TOKEN"],
  claude: ["ANTHROPIC_API_KEY"],
  integrations: ["LINEAR_API_KEY", "SENTRY_TOKEN", "GITHUB_TOKEN", "GITLAB_TOKEN", "GITLAB_HOST"],
  google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
};

const origin = (c: AdminContext) => new URL(c.req.url).origin;
const googleRedirect = (c: AdminContext) => `${origin(c)}/admin/setup/google/callback`;

function statusOf(env: Env): Record<StepId, StepStatus> {
  return {
    telegram: env.TELEGRAM_BOT_TOKEN && env.OWNER_TELEGRAM_ID && env.PUBLIC_URL ? "done" : "todo",
    claude: env.ANTHROPIC_API_KEY ? "done" : "todo",
    integrations: env.LINEAR_API_KEY || env.SENTRY_TOKEN || env.GITHUB_TOKEN || env.GITLAB_TOKEN ? "done" : "optional",
    google: env.GOOGLE_REFRESH_TOKEN ? "done" : "optional",
    agent: env.AGENT_ID && env.VAULT_ID && env.ENVIRONMENT_ID ? "done" : "todo",
  };
}

async function page(c: AdminContext, step: StepId, body: Child) {
  const status = statusOf(c.env);
  const current = STEPS.find((s) => s.id === step)!;
  const index = STEPS.indexOf(current);
  const next = STEPS[index + 1];
  return render(
    c,
    `Setup · ${current.title}`,
    "/admin/setup",
    <div style="display:grid;grid-template-columns:190px minmax(0,680px);gap:24px;align-items:start">
      <nav style="display:grid;gap:2px">
        {STEPS.map((s) => (
          <a href={`/admin/setup/${s.id}`} class={`step ${s.id === step ? "on" : ""} ${status[s.id] === "done" ? "done" : ""}`}>
            <span class="dot">✓</span>
            {s.title}
            {status[s.id] === "optional" && <span class="opt">Optional</span>}
          </a>
        ))}
      </nav>
      <div>
        <Flash {...flashOf(c)} />
        {body}
        <div class="row between">
          <span />
          {next ? (
            <a class="button ghost" href={`/admin/setup/${next.id}`}>
              {next.title} →
            </a>
          ) : (
            <a class="button ghost" href="/admin">
              Go to overview →
            </a>
          )}
        </div>
      </div>
    </div>,
    {
      crumb: (
        <>
          Setup › <b>{current.title}</b>
        </>
      ),
    },
  );
}

function Steps({ children }: { children: Child }) {
  return <ol class="steps-text">{children}</ol>;
}

/** A value to paste somewhere else, with a copy button. */
function Copy({ value }: { value: string }) {
  return (
    <div class="row" style="flex-wrap:nowrap">
      <input value={value} readonly style="font-family:var(--mono);font-size:12px" />
      <button
        type="button"
        class="ghost"
        onclick={`navigator.clipboard.writeText(${JSON.stringify(value)});this.textContent='Copied'`}
      >
        Copy
      </button>
    </div>
  );
}

export function setupRoutes(app: Hono<AdminEnv>) {
  app.get("/setup", (c) => {
    const status = statusOf(c.env);
    const first = STEPS.find((s) => status[s.id] === "todo") ?? STEPS[0];
    return c.redirect(`/admin/setup/${first.id}`);
  });

  // 1. Telegram: token, webhook, owner claim

  app.get("/setup/telegram", async (c) => {
    const env = c.env;
    const bot = env.TELEGRAM_BOT_TOKEN ? await checkTelegram(env.TELEGRAM_BOT_TOKEN).catch(() => null) : null;
    const webhookOk = env.PUBLIC_URL === origin(c);
    return page(
      c,
      "telegram",
      <>
        <Card title="1. Bot token">
          <Steps>
            <li>
              In Telegram, message{" "}
              <a class="link" href="https://t.me/BotFather">
                @BotFather
              </a>
              , send <code>/newbot</code> and copy the token.
            </li>
            <li>In @BotFather, open your bot's settings and turn on topics for private chats.</li>
          </Steps>
          <form method="post" action="/admin/setup/save/telegram" class="stack">
            <Tested check="telegram" fields={["TELEGRAM_BOT_TOKEN"]} base={CHECK_BASE}>
              <Secret
                label="Bot token"
                name="TELEGRAM_BOT_TOKEN"
                saved={Boolean(env.TELEGRAM_BOT_TOKEN)}
                placeholder="123456:ABC..."
              />
            </Tested>
            <div>
              <button>Save</button>
            </div>
          </form>
        </Card>

        <Card title="2. Connect" actions={webhookOk && <Badge tone="good">Connected</Badge>}>
          <p class="sub" style="margin:0 0 12px">
            Points Telegram at this app ({origin(c)}/telegram) and sets the bot's command menu.
          </p>
          <form method="post" action="/admin/setup/telegram/webhook">
            <button disabled={!env.TELEGRAM_BOT_TOKEN} class={webhookOk ? "ghost" : ""}>
              {webhookOk ? "Reconnect" : "Connect Telegram"}
            </button>
          </form>
        </Card>

        <Card title="3. Owner" actions={env.OWNER_TELEGRAM_ID && <Badge tone="good">Set</Badge>}>
          {env.OWNER_TELEGRAM_ID ? (
            <p class="sub" style="margin:0">
              Telegram user {env.OWNER_TELEGRAM_ID} owns this bot. Only they can use it and log in to this dashboard.
            </p>
          ) : (
            <>
              <p class="sub" style="margin:0 0 12px">
                Open a one-time link in Telegram and tap Start. Whoever does becomes the only user of the bot.
              </p>
              <div id="claim">
                <button hx-post="/admin/setup/telegram/claim" hx-target="#claim" disabled={!bot?.username || !webhookOk}>
                  Get owner link
                </button>
                {(!bot?.username || !webhookOk) && <p class="faint small">Save the token and connect Telegram first.</p>}
              </div>
            </>
          )}
        </Card>
      </>,
    );
  });

  app.post("/setup/telegram/webhook", async (c) => {
    const env = c.env;
    const api = telegram(env);
    try {
      await api.setWebhook(`${origin(c)}/telegram`, {
        secret_token: env.TELEGRAM_WEBHOOK_SECRET,
        allowed_updates: ["message", "callback_query"],
        drop_pending_updates: true,
      });
      await api.setMyCommands(COMMANDS);
      await writeSettings(env, { PUBLIC_URL: origin(c) });
      return back(c, "/admin/setup/telegram", "Telegram is connected to this app.");
    } catch (e) {
      return back(c, "/admin/setup/telegram", `Couldn't connect: ${(e as Error).message}`, false);
    }
  });

  app.post("/setup/telegram/claim", async (c) => {
    const bot = await checkTelegram(c.env.TELEGRAM_BOT_TOKEN).catch(() => null);
    if (!bot?.username) return c.html(<Result ok={false} message="Check the bot token first." />);
    const code = randomToken(18);
    await writeSettings(c.env, { CLAIM_TOKEN_HASH: await sha256(code), CLAIM_EXPIRES: String(Date.now() + CLAIM_TTL_MS) });
    const link = `https://t.me/${bot.username}?start=claim_${code}`;
    return c.html(
      <div hx-get="/admin/setup/telegram/owner" hx-trigger="every 3s" hx-swap="none">
        <div class="row">
          <a class="button" href={link} target="_blank" rel="noopener">
            Open @{bot.username} in Telegram
          </a>
          <span class="muted small">Then tap Start. This page updates by itself. The link works for 15 minutes.</span>
        </div>
      </div>,
    );
  });

  // Polled while waiting for the claim; reloads the page once the owner is set.
  app.get("/setup/telegram/owner", (c) => {
    if (c.env.OWNER_TELEGRAM_ID) c.header("HX-Refresh", "true");
    return c.body(null, 204);
  });

  // 2. Claude

  app.get("/setup/claude", (c) =>
    page(
      c,
      "claude",
      <Card title="API key">
        <p class="sub" style="margin:0 0 12px">
          Use a key from the Claude Console organization linked to your Max, Ultra or Team plan, so its monthly API credit pays
          for the bot. The bot never uses your Claude subscription.{" "}
          <a class="link" href="https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans">
            How to claim the credit
          </a>
        </p>
        <form method="post" action="/admin/setup/save/claude" class="stack">
          <Tested check="claude" fields={["ANTHROPIC_API_KEY"]} base={CHECK_BASE}>
            <Secret
              label="Anthropic API key"
              name="ANTHROPIC_API_KEY"
              saved={Boolean(c.env.ANTHROPIC_API_KEY)}
              placeholder="sk-ant-..."
            />
          </Tested>
          <div>
            <button>Save</button>
          </div>
        </form>
      </Card>,
    ),
  );

  // 3. Integrations: read-only tokens

  app.get("/setup/integrations", (c) => {
    const env = c.env;
    const gitlabHost = env.GITLAB_HOST || "gitlab.com";
    const tokenLink = (href: string, text: string) => (
      <a class="link" href={href} target="_blank" rel="noopener">
        {text}
      </a>
    );
    return page(
      c,
      "integrations",
      <Card title="Read-only tokens">
        <p class="sub" style="margin:0 0 12px">
          Each one is optional: leave it empty and the agent won't use that source. Give every token read access only.
        </p>
        <form method="post" action="/admin/setup/save/integrations" class="stack">
          <Tested check="linear" fields={["LINEAR_API_KEY"]} base={CHECK_BASE}>
            <Secret
              label="Linear API key"
              name="LINEAR_API_KEY"
              saved={Boolean(env.LINEAR_API_KEY)}
              hint={tokenLink("https://linear.app/settings/account/security", "Create one in Linear → Security & access")}
            />
          </Tested>
          <Tested check="sentry" fields={["SENTRY_TOKEN"]} base={CHECK_BASE}>
            <Secret
              label="Sentry auth token"
              name="SENTRY_TOKEN"
              saved={Boolean(env.SENTRY_TOKEN)}
              hint={tokenLink(
                "https://sentry.io/settings/account/api/auth-tokens/",
                "Create one with org:read, project:read, event:read",
              )}
            />
          </Tested>
          <Tested check="github" fields={["GITHUB_TOKEN"]} base={CHECK_BASE}>
            <Secret
              label="GitHub token"
              name="GITHUB_TOKEN"
              saved={Boolean(env.GITHUB_TOKEN)}
              hint={tokenLink(
                "https://github.com/settings/personal-access-tokens/new",
                "Fine-grained token: Contents, Issues and Metadata, read-only",
              )}
            />
          </Tested>
          <Secret
            label="GitLab token"
            name="GITLAB_TOKEN"
            saved={Boolean(env.GITLAB_TOKEN)}
            hint={tokenLink(
              `https://${gitlabHost}/-/user_settings/personal_access_tokens?name=ops-bot&scopes=read_api,read_repository`,
              "Opens GitLab's token page with read_api and read_repository selected",
            )}
          />
          <Tested check="gitlab" fields={["GITLAB_TOKEN", "GITLAB_HOST"]} base={CHECK_BASE}>
            <Field label="GitLab host" name="GITLAB_HOST" value={gitlabHost} />
          </Tested>
          <div class="row">
            <button>Save</button>
            <span class="faint small">After changing tokens, press "Apply changes" on the Agent step.</span>
          </div>
        </form>
      </Card>,
    );
  });

  // 4. Google Drive: OAuth with your own client

  app.get("/setup/google", (c) => {
    const env = c.env;
    return page(
      c,
      "google",
      <>
        <Card title="1. Google OAuth client" actions={env.GOOGLE_CLIENT_ID && <Badge tone="good">Saved</Badge>}>
          <Steps>
            <li>
              In the Google Cloud console, create a project and{" "}
              <a
                class="link"
                href="https://console.cloud.google.com/apis/library/drive.googleapis.com"
                target="_blank"
                rel="noopener"
              >
                enable the Google Drive API
              </a>
              .
            </li>
            <li>
              Configure the consent screen (External), then publish it to production. Testing apps get tokens that expire in 7
              days.
            </li>
            <li>
              Create an OAuth client of type <b>Web application</b>, select <b>Use this client for an AI-powered agent</b>, and
              add this redirect URI:
            </li>
          </Steps>
          <div style="margin:0 0 14px">
            <Copy value={googleRedirect(c)} />
          </div>
          <form method="post" action="/admin/setup/save/google" class="stack">
            <Field label="Client id" name="GOOGLE_CLIENT_ID" value={env.GOOGLE_CLIENT_ID} />
            <Secret label="Client secret" name="GOOGLE_CLIENT_SECRET" saved={Boolean(env.GOOGLE_CLIENT_SECRET)} />
            <div>
              <button>Save</button>
            </div>
          </form>
        </Card>
        <Card title="2. Authorize" actions={env.GOOGLE_REFRESH_TOKEN && <Badge tone="good">Connected</Badge>}>
          <p class="sub" style="margin:0 0 12px">
            The bot gets read access to your Drive and write access only to files it creates (reports).
          </p>
          <div class="row">
            {env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? (
              <a class="button" href="/admin/setup/google/start" hx-boost="false">
                {env.GOOGLE_REFRESH_TOKEN ? "Authorize again" : "Authorize with Google"}
              </a>
            ) : (
              <span class="faint">Save the client id and secret first.</span>
            )}
            {env.GOOGLE_REFRESH_TOKEN && (
              <form method="post" action="/admin/setup/google/disconnect" hx-confirm="Disconnect Google Drive?">
                <button class="danger">Disconnect</button>
              </form>
            )}
          </div>
        </Card>
      </>,
    );
  });

  app.get("/setup/google/start", (c) => {
    if (!c.env.GOOGLE_CLIENT_ID) return back(c, "/admin/setup/google", "Save the client id first.", false);
    const state = randomToken(18);
    setCookie(c, "google_state", state, {
      path: "/admin/setup/google",
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      maxAge: 600,
    });
    return c.redirect(googleAuthUrl(c.env.GOOGLE_CLIENT_ID, googleRedirect(c), state));
  });

  app.get("/setup/google/callback", async (c) => {
    const expected = getCookie(c, "google_state");
    deleteCookie(c, "google_state", { path: "/admin/setup/google" });
    const code = c.req.query("code");
    if (!expected || c.req.query("state") !== expected || !code) {
      return back(c, "/admin/setup/google", c.req.query("error") ?? "Sign-in was cancelled or expired. Try again.", false);
    }
    try {
      const refreshToken = await exchangeGoogleCode({
        code,
        clientId: c.env.GOOGLE_CLIENT_ID!,
        clientSecret: c.env.GOOGLE_CLIENT_SECRET!,
        redirectUri: googleRedirect(c),
      });
      await writeSettings(c.env, { GOOGLE_REFRESH_TOKEN: refreshToken });
      return back(c, "/admin/setup/google", 'Google Drive connected. Press "Apply changes" on the Agent step.');
    } catch (e) {
      return back(c, "/admin/setup/google", (e as Error).message, false);
    }
  });

  app.post("/setup/google/disconnect", async (c) => {
    await writeSettings(c.env, { GOOGLE_REFRESH_TOKEN: "" });
    return back(c, "/admin/setup/google", 'Google Drive disconnected. Press "Apply changes" on the Agent step.');
  });

  // 5. Agent

  app.get("/setup/agent", (c) => {
    const env = c.env;
    const ready = Boolean(env.ANTHROPIC_API_KEY && env.KB_MCP_SECRET && env.PUBLIC_URL);
    const exists = Boolean(env.AGENT_ID);
    return page(
      c,
      "agent",
      <Card title="Investigator agent" actions={exists && <Badge tone="good">Created</Badge>}>
        <p class="sub" style="margin:0 0 12px">
          Creates the agent on the Claude Platform with its sandbox, a vault holding your integration tokens, and the report
          skill. Press it again after changing tokens or connecting Google.
        </p>
        {!ready && <p class="result bad">Finish the Telegram and Claude steps first.</p>}
        <button hx-post="/admin/setup/agent" hx-target="#agent-log" disabled={!ready}>
          {exists ? "Apply changes" : "Create agent"}
        </button>
        <span class="faint small" style="margin-left:8px">
          Model: {DEFAULT_INVESTIGATOR_MODEL}
        </span>
        <div id="agent-log" />
      </Card>,
    );
  });

  app.post("/setup/agent", async (c) => {
    const env = c.env;
    const lines: string[] = [];
    try {
      const previous = env.AGENT_STATE ? (JSON.parse(env.AGENT_STATE) as AgentState) : undefined;
      const state = await syncAgent({
        vars: env as unknown as Record<string, string | undefined>,
        publicUrl: env.PUBLIC_URL || origin(c),
        system: AGENT_SYSTEM,
        skillFiles: AGENT_SKILL_FILES,
        state: previous,
        log: (line) => lines.push(line),
      });
      await writeSettings(env, {
        AGENT_STATE: JSON.stringify(state),
        AGENT_ID: state.agentId!,
        ENVIRONMENT_ID: state.environmentId!,
        VAULT_ID: state.vaultId!,
      });
      c.header("HX-Refresh", "true");
      return c.html(<Log ok log={lines.join("\n")} />);
    } catch (e) {
      lines.push(`✗ ${(e as Error).message}`);
      return c.html(<Log ok={false} log={lines.join("\n")} />);
    }
  });

  // Saving and checks

  app.post("/setup/save/:step", async (c) => {
    const step = c.req.param("step") as StepId;
    const allowed = FIELDS[step];
    if (!allowed) return c.notFound();
    const form = await c.req.formData();
    const updates: Partial<Record<SettingKey, string>> = {};
    for (const key of allowed) {
      const value = String(form.get(key) ?? "").trim();
      if (value) updates[key] = value; // empty secret fields keep the saved value
    }
    if (step === "telegram") {
      if (!c.env.TELEGRAM_WEBHOOK_SECRET) updates.TELEGRAM_WEBHOOK_SECRET = randomToken(32);
      if (!c.env.KB_MCP_SECRET) updates.KB_MCP_SECRET = randomToken(32);
    }
    try {
      await writeSettings(c.env, updates);
    } catch (e) {
      return back(c, `/admin/setup/${step}`, (e as Error).message, false);
    }
    return back(c, `/admin/setup/${step}`, "Saved.");
  });

  app.post("/setup/check/:name", async (c) => {
    const form = await c.req.formData();
    const value = (k: keyof Env) => String(form.get(k) ?? "").trim() || String(c.env[k] ?? "");
    const checks: Record<string, () => Promise<Check>> = {
      telegram: () => checkTelegram(value("TELEGRAM_BOT_TOKEN")),
      claude: () => checkAnthropic(value("ANTHROPIC_API_KEY")),
      linear: () => checkLinear(value("LINEAR_API_KEY")),
      sentry: () => checkSentry(value("SENTRY_TOKEN")),
      github: () => checkGitHub(value("GITHUB_TOKEN")),
      gitlab: () => checkGitLab(value("GITLAB_TOKEN"), value("GITLAB_HOST") || "gitlab.com"),
    };
    const check = checks[c.req.param("name")];
    if (!check) return c.notFound();
    const r = await check().catch((e: Error) => ({ ok: false, message: e.message }));
    return c.html(<Result ok={r.ok} message={r.message} />);
  });
}
