import type { Hono } from "hono";
import { Db } from "../lib/db";
import { addKbItem, deleteKbItem, getKbItem, kbNamespaces, listKbItems, searchKb, type KbItem } from "../lib/kb";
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
        <Flash {...flashOf(c)} />
        <form method="get" action="/admin/kb" class="toolbar">
          <input name="q" value={q} placeholder="Search by meaning…  ( / )" />
          <select name="ns">
            <option value="">All namespaces</option>
            {allNs.map((n) => (
              <option value={n} selected={n === ns}>
                {n}
              </option>
            ))}
          </select>
          <select name="type">
            <option value="">Any type</option>
            {TYPES.map((t) => (
              <option value={t} selected={t === type}>
                {t}
              </option>
            ))}
          </select>
          <button class="ghost">{q ? "Search" : "Filter"}</button>
        </form>

        <Card flush>
          {hits ? (
            hits.length ? (
              <table>
                <tbody>
                  {hits.map((h) => (
                    <tr>
                      <td class="top">
                        <a href={`/admin/kb/${h.itemId}`} class="title">
                          {h.title ?? `Item ${h.itemId}`}
                        </a>
                        <span class="faint small">
                          {" "}
                          · {h.namespace} · {h.type} · {h.score.toFixed(2)}
                        </span>
                        <div class="muted small">{h.text.replace(/\s+/g, " ").slice(0, 220)}</div>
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

        <Card title="New note">
          <form method="post" action="/admin/kb" class="stack" style="max-width:none">
            <div class="row" style="align-items:flex-end">
              <label style="width:180px">
                Namespace
                <select name="ns" required>
                  {allNs.map((n) => (
                    <option value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <div style="flex:1;min-width:200px">
                <Field label="Title" name="title" placeholder="Deploy checklist" />
              </div>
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
    const title = item.title ?? `Item ${item.id}`;
    return render(
      c,
      title,
      "/admin/kb",
      <>
        <Title
          title={title}
          sub={
            <span class="row" style="gap:14px">
              <Badge>{item.type}</Badge>
              <span>{item.namespace}</span>
              <span>Saved {when(item.created_at)}</span>
              {item.source_url && (
                <a class="link" href={item.source_url}>
                  Source
                </a>
              )}
            </span>
          }
        />
        <Card>
          <pre class="box">{item.body}</pre>
        </Card>
      </>,
      {
        crumb: (
          <>
            <a href="/admin/kb">Knowledge base</a> › <b>{title}</b>
          </>
        ),
        actions: (
          <form method="post" action={`/admin/kb/${item.id}/delete`} hx-confirm="Delete this item from the knowledge base?">
            <button class="danger">Delete</button>
          </form>
        ),
      },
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
      <tbody>
        {items.map((i) => (
          <tr>
            <td>
              <a href={`/admin/kb/${i.id}`} class="title">
                {i.title ?? i.body.slice(0, 80)}
              </a>
            </td>
            <td class="muted">{i.namespace}</td>
            <td>
              <Badge>{i.type}</Badge>
            </td>
            <td class="num muted" style="width:90px">
              {when(i.created_at)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
