import type { Hono } from "hono";
import { Db, type Client } from "../lib/db";
import { telegram } from "../lib/telegram";
import { Badge, Card, Empty, Field, Flash } from "../ui/components";
import { back, flashOf, render, type AdminEnv } from "./app";

const SLUG = /^[a-z0-9][a-z0-9_-]{1,31}$/;

/** Splits a textarea or comma list into trimmed values. */
export function parseList(value: File | string | null): string[] {
  return String(value ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function createTopic(env: AdminEnv["Bindings"], name: string): Promise<number | null> {
  try {
    const topic = await telegram(env).createForumTopic(Number(env.OWNER_TELEGRAM_ID), name);
    return topic.message_thread_id;
  } catch {
    return null;
  }
}

function ClientForm({ client }: { client: Client }) {
  return (
    <form method="post" action={`/admin/clients/${client.slug}`} class="stack">
      <Field label="Name" name="name" value={client.name} required />
      <Field label="Linear teams" name="linear_teams" value={client.linear_teams.join(", ")} hint="Team keys, e.g. ENG, OPS" />
      <Field label="Sentry projects" name="sentry" value={client.sentry.join(", ")} hint="org/project, comma-separated" />
      <Field
        label="Repositories"
        name="repos"
        value={client.repos.join("\n")}
        textarea
        hint="One per line: github:owner/repo or gitlab:group/project"
      />
      <Field
        label="Google Drive folder id"
        name="drive_folder"
        value={client.drive_folder}
        hint="Documents the agent should search first"
      />
      <Field
        label="Senders"
        name="senders"
        value={client.senders.join("\n")}
        textarea
        hint="Names or @usernames whose forwarded messages belong to this client"
      />
      <Field
        label="Context"
        name="context"
        value={client.context}
        textarea
        hint="Stack, domain terms, conventions. Added to every prompt for this client."
      />
      <div class="row">
        <button>Save</button>
        <a class="button ghost" href="/admin/clients">
          Cancel
        </a>
      </div>
    </form>
  );
}

export function clientRoutes(app: Hono<AdminEnv>) {
  app.get("/clients", async (c) => {
    const clients = await Db.from(c.env).allClients();
    return render(
      c,
      "Clients",
      "/admin/clients",
      <>
        <Flash {...flashOf(c)} />
        <Card title={`${clients.length} client${clients.length === 1 ? "" : "s"}`} flush>
          {clients.length ? (
            <table>
              <tbody>
                {clients.map((cl) => (
                  <tr>
                    <td>
                      <a href={`/admin/clients/${cl.slug}`}>
                        <span class="title">{cl.name}</span>
                        <span class="faint"> #{cl.slug}</span>
                      </a>
                    </td>
                    <td class="muted small">{cl.repos.join(", ") || "No repos"}</td>
                    <td class="muted small">{cl.linear_teams.join(", ")}</td>
                    <td class="num">
                      {!cl.active ? (
                        <Badge>Inactive</Badge>
                      ) : cl.topic_id ? (
                        <Badge tone="good">Topic</Badge>
                      ) : (
                        <Badge tone="warn">No topic</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No clients yet.</Empty>
          )}
        </Card>
        <Card title="New client">
          <form method="post" action="/admin/clients" class="row" style="align-items:flex-end">
            <div style="width:160px">
              <Field label="Slug" name="slug" placeholder="acme" required />
            </div>
            <div style="flex:1;min-width:200px">
              <Field label="Name" name="name" placeholder="Acme Corp" required />
            </div>
            <button>Add client</button>
          </form>
          <p class="sub small" style="margin-top:8px">
            The slug is used as #acme in Telegram. A topic is created for the client.
          </p>
        </Card>
      </>,
    );
  });

  app.post("/clients", async (c) => {
    const form = await c.req.formData();
    const slug = String(form.get("slug") ?? "").trim();
    const name = String(form.get("name") ?? "").trim();
    if (!SLUG.test(slug) || !name) return back(c, "/admin/clients", "Slug must be lowercase letters, digits, - or _.", false);
    const db = Db.from(c.env);
    if (await db.clientAny(slug)) return back(c, "/admin/clients", `#${slug} already exists.`, false);
    const topicId = await createTopic(c.env, name);
    await db.addClient(slug, name, topicId);
    return back(
      c,
      `/admin/clients/${slug}`,
      topicId
        ? `${name} added with its own topic.`
        : `${name} added, but its topic couldn't be created. Check topics are on in @BotFather.`,
      Boolean(topicId),
    );
  });

  app.get("/clients/:slug", async (c) => {
    const client = await Db.from(c.env).clientAny(c.req.param("slug"));
    if (!client) return c.notFound();
    return render(
      c,
      client.name,
      "/admin/clients",
      <>
        <Flash {...flashOf(c)} />
        <Card>
          <ClientForm client={client} />
        </Card>
      </>,
      {
        crumb: (
          <>
            <a href="/admin/clients">Clients</a> › <b>{client.name}</b>
          </>
        ),
        actions: (
          <>
            <a class="button ghost" href={`/admin/cases?client=${client.slug}`}>
              Cases
            </a>
            {!client.topic_id && (
              <form method="post" action={`/admin/clients/${client.slug}/topic`}>
                <button class="ghost">Create topic</button>
              </form>
            )}
            <form method="post" action={`/admin/clients/${client.slug}/active`}>
              <input type="hidden" name="active" value={client.active ? "0" : "1"} />
              <button class={client.active ? "danger" : "ghost"}>{client.active ? "Deactivate" : "Reactivate"}</button>
            </form>
          </>
        ),
      },
    );
  });

  app.post("/clients/:slug", async (c) => {
    const slug = c.req.param("slug");
    const db = Db.from(c.env);
    if (!(await db.clientAny(slug))) return c.notFound();
    const form = await c.req.formData();
    const text = (k: string) => String(form.get(k) ?? "").trim();
    await db.setClientField(slug, "name", text("name") || slug);
    await db.setClientField(slug, "linear_teams", parseList(form.get("linear_teams")));
    await db.setClientField(slug, "sentry", parseList(form.get("sentry")));
    await db.setClientField(slug, "repos", parseList(form.get("repos")));
    await db.setClientField(slug, "senders", parseList(form.get("senders")));
    await db.setClientField(slug, "drive_folder", text("drive_folder") || null);
    await db.setClientField(slug, "context", text("context"));
    return back(c, `/admin/clients/${slug}`, "Saved.");
  });

  app.post("/clients/:slug/topic", async (c) => {
    const slug = c.req.param("slug");
    const db = Db.from(c.env);
    const client = await db.clientAny(slug);
    if (!client) return c.notFound();
    const id = await createTopic(c.env, client.name);
    if (!id)
      return back(c, `/admin/clients/${slug}`, "Couldn't create the topic. Turn on topics for the bot in @BotFather.", false);
    await db.setClientField(slug, "topic_id", id);
    return back(c, `/admin/clients/${slug}`, "Topic created.");
  });

  app.post("/clients/:slug/active", async (c) => {
    const slug = c.req.param("slug");
    const active = (await c.req.formData()).get("active") === "1";
    await Db.from(c.env).setClientActive(slug, active);
    return back(c, `/admin/clients/${slug}`, active ? "Client reactivated." : "Client deactivated. Its data is kept.");
  });
}
