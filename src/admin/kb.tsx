import type { Hono } from "hono";
import { addKbItem, deleteKbItem, getKbItem, kbNamespaces, listKbItems, searchKb, type KbItem } from "../lib/kb";
import { Db } from "../lib/db";
import { Badge, Card, Empty, Field, Flash, Title, when } from "../ui/components";
import { back, flashOf, render, type AdminEnv } from "./app";

const TYPES = ["note", "link", "answer", "report"] as const;

export function kbRoutes(app: Hono<AdminEnv>) {
  app.get("/kb", async (c) => {
    const q = c.req.query("q")?.trim() ?? "";
    const ns = c.req.query("ns") || undefined;
    const type = c.req.query("type") || undefined;
    const [namespaces, clients] = await Promise.all([kbNamespaces(c.env), Db.from(c.env).allClients()]);
    const hits = q ? await searchKb(c.env, q, { namespace: ns, type, limit: 20 }) : null;
    const items = hits ? null : await listKbItems(c.env, { namespace: ns, type });
    const allNs = [...new Set([...clients.map((cl) => cl.slug), "personal", ...namespaces])];

    return render(
      c,
      "Knowledge base",
      "/admin/kb",
      <>
        <Title title="Knowledge base" sub="Reports, notes and saved answers the agent can search." />
        <Flash {...flashOf(c)} />
        <form method="get" action="/admin/kb" class="row" style="margin-bottom:16px">
          <input
            name="q"
            value={q}
            placeholder="Search by meaning, e.g. 'payment webhook timeouts'"
            style="flex:1;min-width:240px"
          />
          <select name="ns" style="width:auto">
            <option value="">All namespaces</option>
            {allNs.map((n) => (
              <option value={n} selected={n === ns}>
                {n}
              </option>
            ))}
          </select>
          <select name="type" style="width:auto">
            <option value="">Any type</option>
            {TYPES.map((t) => (
              <option value={t} selected={t === type}>
                {t}
              </option>
            ))}
          </select>
          <button>{q ? "Search" : "Filter"}</button>
        </form>

        <Card>
          {hits ? (
            hits.length ? (
              <table>
                <tbody>
                  {hits.map((h) => (
                    <tr>
                      <td>
                        <a href={`/admin/kb/${h.itemId}`}>{h.title ?? `Item ${h.itemId}`}</a>{" "}
                        <span class="muted small">
                          {h.namespace} · {h.type} · score {h.score.toFixed(2)}
                        </span>
                        <div class="muted small">{h.text.replace(/\s+/g, " ").slice(0, 240)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>No matches.</Empty>
            )
          ) : items!.length ? (
            <ItemTable items={items!} />
          ) : (
            <Empty>Nothing saved yet.</Empty>
          )}
        </Card>

        <Card title="Add a note">
          <form method="post" action="/admin/kb" class="stack">
            <div class="grid">
              <label>
                Namespace
                <select name="ns" required>
                  {allNs.map((n) => (
                    <option value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <Field label="Title" name="title" placeholder="Deploy checklist" />
            </div>
            <Field label="Text" name="body" textarea required />
            <Field label="Source URL (optional)" name="url" type="url" />
            <div>
              <button>Save note</button>
            </div>
          </form>
        </Card>
      </>,
    );
  });

  app.post("/kb", async (c) => {
    const form = await c.req.formData();
    const text = (k: string) => String(form.get(k) ?? "").trim();
    const body = text("body");
    const namespace = text("ns");
    if (!body || !namespace) return back(c, "/admin/kb", "Namespace and text are required.", false);
    const url = text("url") || null;
    await addKbItem(c.env, {
      namespace,
      type: url ? "link" : "note",
      title: text("title") || body.split("\n")[0]!.slice(0, 120),
      body,
      source_url: url,
    });
    return back(c, "/admin/kb", "Saved. It becomes searchable in a few seconds.");
  });

  app.get("/kb/:id", async (c) => {
    const item = await getKbItem(c.env, Number(c.req.param("id")));
    if (!item) return c.notFound();
    return render(
      c,
      item.title ?? `Item ${item.id}`,
      "/admin/kb",
      <>
        <Title
          title={item.title ?? `Item ${item.id}`}
          sub={
            <>
              <Badge>{item.type}</Badge> {item.namespace} · saved {when(item.created_at)}
              {item.source_url && (
                <>
                  {" · "}
                  <a href={item.source_url}>source</a>
                </>
              )}
            </>
          }
          actions={
            <form method="post" action={`/admin/kb/${item.id}/delete`} hx-confirm="Delete this item from the knowledge base?">
              <button class="danger">Delete</button>
            </form>
          }
        />
        <Card>
          <pre class="box">{item.body}</pre>
        </Card>
      </>,
    );
  });

  app.post("/kb/:id/delete", async (c) => {
    await deleteKbItem(c.env, Number(c.req.param("id")));
    return back(c, "/admin/kb", "Deleted.");
  });
}

function ItemTable({ items }: { items: KbItem[] }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th>Namespace</th>
          <th>Type</th>
          <th>Saved</th>
        </tr>
      </thead>
      <tbody>
        {items.map((i) => (
          <tr>
            <td>
              <a href={`/admin/kb/${i.id}`}>{i.title ?? i.body.slice(0, 80)}</a>
            </td>
            <td>{i.namespace}</td>
            <td>
              <Badge>{i.type}</Badge>
            </td>
            <td class="muted">{when(i.created_at)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
