// Live checks for tokens entered in the web setup or the CLI wizard. Each returns a one-line result.
import Anthropic from "@anthropic-ai/sdk";

export interface Check {
  ok: boolean;
  message: string;
}

const pass = (message: string): Check => ({ ok: true, message });
const failed = (message: string): Check => ({ ok: false, message });

async function getJson(url: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: text };
  }
}

export async function checkTelegram(token: string): Promise<Check & { username?: string }> {
  if (!token) return failed("Enter the bot token first.");
  const { body } = await getJson(`https://api.telegram.org/bot${token}/getMe`);
  const r = body as { ok: boolean; result?: { username: string }; description?: string };
  return r.ok
    ? { ...pass(`Connected to @${r.result!.username}`), username: r.result!.username }
    : failed(r.description ?? "Invalid token");
}

/** Finds the id of whoever last messaged the bot. Works only before the webhook is set. */
export async function findOwnerId(token: string): Promise<Check & { id?: number }> {
  const { body } = await getJson(`https://api.telegram.org/bot${token}/getUpdates?limit=10&timeout=0`);
  const r = body as { ok: boolean; result?: { message?: { from?: { id: number; first_name: string } } }[]; description?: string };
  if (!r.ok) return failed(r.description ?? "Couldn't read updates");
  const from = r.result
    ?.map((u) => u.message?.from)
    .filter(Boolean)
    .at(-1);
  return from
    ? { ...pass(`Found ${from.first_name} (${from.id})`), id: from.id }
    : failed("No messages yet. Send any message to your bot, then try again.");
}

export async function checkAnthropic(key: string): Promise<Check> {
  if (!key) return failed("Enter the API key first.");
  try {
    await new Anthropic({ apiKey: key }).models.list({ limit: 1 });
    return pass("API key works.");
  } catch (e) {
    return failed((e as Error).message);
  }
}

export async function checkLinear(key: string): Promise<Check> {
  const { body } = await getJson("https://api.linear.app/graphql", {
    method: "POST",
    headers: { authorization: key, "content-type": "application/json" },
    body: JSON.stringify({ query: "{ viewer { name } organization { name } }" }),
  });
  const r = body as { data?: { viewer: { name: string }; organization: { name: string } }; errors?: { message: string }[] };
  return r.data ? pass(`${r.data.viewer.name} in ${r.data.organization.name}`) : failed(r.errors?.[0]?.message ?? "Invalid key");
}

export async function checkSentry(token: string): Promise<Check> {
  const { status, body } = await getJson("https://sentry.io/api/0/organizations/", {
    headers: { authorization: `Bearer ${token}` },
  });
  if (status !== 200) return failed(`HTTP ${status}`);
  const orgs = (body as { slug: string }[]).map((o) => o.slug);
  return pass(`Organizations: ${orgs.join(", ") || "none"}`);
}

export async function checkGitHub(token: string): Promise<Check> {
  const { status, body } = await getJson("https://api.github.com/user", {
    headers: { authorization: `Bearer ${token}`, "user-agent": "ops-bot-setup", accept: "application/vnd.github+json" },
  });
  return status === 200 ? pass(`Signed in as ${(body as { login: string }).login}`) : failed(`HTTP ${status}`);
}

export async function checkGitLab(token: string, host = "gitlab.com"): Promise<Check> {
  const { status, body } = await getJson(`https://${host}/api/v4/user`, { headers: { "private-token": token } });
  return status === 200 ? pass(`Signed in as ${(body as { username: string }).username}`) : failed(`HTTP ${status}`);
}
