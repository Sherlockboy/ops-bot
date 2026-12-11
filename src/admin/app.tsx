import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Child } from "hono/jsx";
import type { Env } from "../env";
import { safeEqual } from "../lib/security";
import { isConfigured } from "../lib/settings";
import {
  consumeLoginToken,
  createSession,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  sessionSecret,
  signingKey,
  verifySession,
} from "../lib/session";
import { BarePage, Card, Icon, Page, type NavItem } from "../ui/components";
import { HTMX_JS } from "../ui/htmx";
import { caseRoutes } from "./cases";
import { clientRoutes } from "./clients";
import { kbRoutes } from "./kb";
import { overview } from "./overview";
import { setupRoutes } from "./setup";
import { usageRoutes } from "./usage";

export type AdminEnv = { Bindings: Env };
export type AdminContext = Context<AdminEnv>;

const NAV: NavItem[] = [
  { href: "/admin", label: "Overview", icon: "home", key: "o" },
  { href: "/admin/clients", label: "Clients", icon: "users", key: "l" },
  { href: "/admin/cases", label: "Cases", icon: "inbox", key: "c" },
  { href: "/admin/kb", label: "Knowledge base", icon: "book", key: "k" },
  { href: "/admin/usage", label: "Usage", icon: "chart", key: "u" },
  { href: "/admin/setup", label: "Settings", icon: "gear", key: "s" },
];

/**
 * Renders a full dashboard page. `active` highlights the nav item; `crumb` replaces
 * the page name in the top bar (e.g. "Cases › #12"); `actions` sit on the right of it.
 */
export async function render(
  c: AdminContext,
  title: string,
  active: string,
  body: Child,
  top: { crumb?: Child; actions?: Child } = {},
) {
  const page = (
    <Page
      title={title}
      brand="ops-bot"
      assets="/admin/assets"
      nav={NAV}
      active={active}
      boost
      crumb={top.crumb}
      actions={top.actions}
      sidebarFooter={
        <form method="post" action="/admin/logout">
          <button class="plain">
            <Icon name="logout" /> Log out
          </button>
        </form>
      }
    >
      {body}
    </Page>
  );
  return c.html(`<!doctype html>${await page.toString()}`);
}

/** Redirects back with a one-line message shown at the top of the page. */
export function back(c: AdminContext, to: string, message: string, ok = true) {
  const url = new URL(to, c.req.url);
  url.searchParams.set(ok ? "ok" : "err", message);
  return c.redirect(`${url.pathname}${url.search}`, 303);
}

export function flashOf(c: AdminContext): { ok: boolean; message: string | null } {
  const ok = c.req.query("ok");
  const err = c.req.query("err");
  return { ok: !err, message: err ?? ok ?? null };
}

async function bare(c: AdminContext, title: string, body: Child, status: 200 | 401 = 200) {
  const page = (
    <BarePage title={title} brand="ops-bot">
      {body}
    </BarePage>
  );
  return c.html(`<!doctype html>${await page.toString()}`, status);
}

export function adminApp() {
  const app = new Hono<AdminEnv>().basePath("/admin");

  app.use(async (c, next) => {
    await next();
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "same-origin");
    c.header("Cache-Control", "no-store");
  });

  app.get("/assets/htmx.js", (c) => {
    c.header("Content-Type", "text/javascript; charset=utf-8");
    return c.body(HTMX_JS, 200, { "Cache-Control": "public, max-age=31536000, immutable" });
  });

  // Login: GET shows a button (so link previews can't use up the token), POST signs in.
  app.get("/login", (c) =>
    bare(
      c,
      "Log in",
      <Card>
        <h1>Open the dashboard</h1>
        <p class="sub" style="margin-bottom:14px">
          You'll stay logged in on this browser for 7 days.
        </p>
        <form method="post" action="/admin/login">
          <input type="hidden" name="t" value={c.req.query("t") ?? ""} />
          <button style="width:100%;justify-content:center">Continue</button>
        </form>
      </Card>,
    ),
  );

  app.post("/login", async (c) => {
    const form = await c.req.formData();
    const token = String(form.get("t") ?? "");
    if (!token || !(await consumeLoginToken(c.env.DB, token))) {
      return bare(c, "Link expired", <LoginHelp message="This link has expired or was already used." />, 401);
    }
    await startSession(c);
    return c.redirect("/admin", 303);
  });

  // First-time setup: until an owner is claimed, APP_SECRET (chosen when deploying) unlocks the dashboard.
  app.post("/setup/login", async (c) => {
    if (c.env.OWNER_TELEGRAM_ID || !c.env.APP_SECRET) return c.redirect("/admin", 303);
    if (!sameOrigin(c)) return c.text("Cross-origin request blocked", 403);
    const password = String((await c.req.formData()).get("password") ?? "");
    if (!safeEqual(password, c.env.APP_SECRET)) {
      await new Promise((r) => setTimeout(r, 1000)); // slow down guessing
      return bare(c, "Set up", <SetupLogin env={c.env} message="That isn't the APP_SECRET you chose when deploying." />, 401);
    }
    await startSession(c);
    return c.redirect("/admin/setup", 303);
  });

  // Everything else needs a valid session, and writes must come from this origin.
  app.use(async (c, next) => {
    if (!sessionSecret(c.env)) return bare(c, "Set up", <SetupLogin env={c.env} />, 401);
    const key = await signingKey(sessionSecret(c.env));
    if (!(await verifySession(key, getCookie(c, SESSION_COOKIE)))) {
      return c.env.OWNER_TELEGRAM_ID ? bare(c, "Log in", <LoginHelp />, 401) : bare(c, "Set up", <SetupLogin env={c.env} />, 401);
    }
    if (c.req.method !== "GET" && !sameOrigin(c)) {
      return c.text("Cross-origin request blocked", 403);
    }
    await next();
  });

  app.post("/logout", (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: "/admin" });
    return bare(c, "Logged out", <LoginHelp message="You are logged out." />);
  });

  app.get("/", async (c) => (isConfigured(c.env) && c.env.AGENT_ID ? overview(c) : c.redirect("/admin/setup")));
  setupRoutes(app);
  clientRoutes(app);
  caseRoutes(app);
  kbRoutes(app);
  usageRoutes(app);

  // Media and reports stored in R2, for the owner only.
  app.get("/files/*", async (c) => {
    const key = decodeURIComponent(c.req.path.replace(/^\/admin\/files\//, ""));
    const obj = await c.env.FILES.get(key);
    if (!obj) return c.notFound();
    return new Response(obj.body, {
      headers: {
        "content-type": obj.httpMetadata?.contentType ?? "application/octet-stream",
        "content-disposition": `inline; filename="${key.split("/").pop()}"`,
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox",
      },
    });
  });

  return app;
}

/** Write requests must come from this site: matching Origin, or the browser's Sec-Fetch-Site header. */
function sameOrigin(c: AdminContext): boolean {
  const origin = c.req.header("origin");
  if (origin && origin !== "null") return origin === new URL(c.req.url).origin;
  return c.req.header("sec-fetch-site") === "same-origin";
}

async function startSession(c: AdminContext) {
  const session = await createSession(await signingKey(sessionSecret(c.env)));
  setCookie(c, SESSION_COOKIE, session, {
    path: "/admin",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

function SetupLogin({ env, message }: { env: AdminEnv["Bindings"]; message?: string }) {
  if (!env.APP_SECRET) {
    return (
      <Card>
        <h1>Not set up yet</h1>
        <p class="sub" style="margin:8px 0 0">
          This deployment has no <code>APP_SECRET</code>. Add it as a secret in the Cloudflare dashboard (Worker → Settings →
          Variables and Secrets), or set the bot up from your computer with <code>npm run setup</code>.
        </p>
      </Card>
    );
  }
  return (
    <Card>
      <h1>Set up ops-bot</h1>
      <p class="sub" style="margin:4px 0 14px">
        Enter the <code>APP_SECRET</code> you chose when deploying. It's only needed until you connect your Telegram account.
      </p>
      {message && <p class="result bad">{message}</p>}
      <form method="post" action="/admin/setup/login" class="stack">
        <input type="password" name="password" placeholder="APP_SECRET" autocomplete="current-password" required autofocus />
        <button style="justify-content:center">Continue</button>
      </form>
    </Card>
  );
}

function LoginHelp({ message }: { message?: string }) {
  return (
    <Card>
      <h1>Log in with Telegram</h1>
      {message && <p>{message}</p>}
      <p class="sub" style="margin:8px 0 0">
        Send <code>/dashboard</code> to your bot. It replies with a one-time link that is valid for 10 minutes.
      </p>
    </Card>
  );
}
