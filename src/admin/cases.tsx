import type { Hono } from "hono";
import { startInvestigation } from "../commands/cases";
import { Db } from "../lib/db";
import { Badge, Card, Empty, Field, Flash, Status, Title, usd, when } from "../ui/components";
import { back, flashOf, render, type AdminEnv } from "./app";

const STATUSES = ["open", "investigating", "reported", "closed"];
const driveUrl = (id: string) => `https://docs.google.com/document/d/${id}/edit`;

export function caseRoutes(app: Hono<AdminEnv>) {
  app.get("/cases", async (c) => {
    const db = Db.from(c.env);
    const client = c.req.query("client") || undefined;
    const status = c.req.query("status") || undefined;
    const [cases, clients] = await Promise.all([db.listCases({ client, status }), db.allClients()]);
    return render(
      c,
      "Cases",
      "/admin/cases",
      <>
        <Title title="Cases" sub="Messages collected per issue, and their investigations." />
        <form method="get" action="/admin/cases" class="row" style="margin-bottom:16px">
          <select name="client" style="width:auto">
            <option value="">All clients</option>
            {clients.map((cl) => (
              <option value={cl.slug} selected={cl.slug === client}>
                {cl.name}
              </option>
            ))}
          </select>
          <select name="status" style="width:auto">
            <option value="">Any status</option>
            {STATUSES.map((s) => (
              <option value={s} selected={s === status}>
                {s}
              </option>
            ))}
          </select>
          <button class="ghost">Filter</button>
        </form>
        <Card>
          {cases.length ? (
            <table>
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Client</th>
                  <th>Status</th>
                  <th class="num">Items</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((k) => (
                  <tr>
                    <td>
                      <a href={`/admin/cases/${k.id}`}>#{k.id}</a> {k.title ?? <span class="muted">untitled</span>}
                    </td>
                    <td>{k.client_slug}</td>
                    <td>
                      <Status value={k.status} />
                    </td>
                    <td class="num">{k.items}</td>
                    <td class="muted">{when(k.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No cases match.</Empty>
          )}
        </Card>
      </>,
    );
  });

  app.get("/cases/:id", async (c) => {
    const db = Db.from(c.env);
    const id = Number(c.req.param("id"));
    const kase = await db.getCase(id);
    if (!kase) return c.notFound();
    const [items, runs, client] = await Promise.all([db.items(id), db.runsForCase(id), db.clientAny(kase.client_slug)]);
    const active = runs.find((r) => ["starting", "running", "collecting"].includes(r.status));
    const latest = runs.find((r) => r.report_r2_key);
    const report = latest ? await (await c.env.FILES.get(latest.report_r2_key!))?.text() : null;

    return render(
      c,
      `Case #${id}`,
      "/admin/cases",
      <>
        <Title
          title={`Case #${id}${kase.title ? ` · ${kase.title}` : ""}`}
          sub={
            <>
              <a href={`/admin/clients/${kase.client_slug}`}>{client?.name ?? kase.client_slug}</a> ·{" "}
              <Status value={kase.status} /> · updated {when(kase.updated_at)}
            </>
          }
          actions={
            kase.status !== "closed" && (
              <>
                <form method="post" action={`/admin/cases/${id}/close`}>
                  <button class="ghost">Close</button>
                </form>
                <form
                  method="post"
                  action={`/admin/cases/${id}/purge`}
                  hx-confirm="Delete this case's messages and files? Reports are kept."
                >
                  <button class="danger">Purge</button>
                </form>
              </>
            )
          }
        />
        <Flash {...flashOf(c)} />

        <Card title="Investigate">
          {active ? (
            <div class="row between">
              <span>
                <Status value={active.status} /> started {when(active.started_at)}. Progress is posted in Telegram.
              </span>
              <form method="post" action={`/admin/cases/${id}/stop`}>
                <input type="hidden" name="run" value={active.id} />
                <button class="danger">Stop</button>
              </form>
            </div>
          ) : kase.status === "closed" ? (
            <p class="muted" style="margin:0">
              This case is closed.
            </p>
          ) : (
            <form method="post" action={`/admin/cases/${id}/investigate`} class="stack">
              <Field label="Hint for the agent (optional)" name="hint" placeholder="Check the payment webhook first" />
              <label class="row" style="color:var(--text)">
                <input type="checkbox" name="deep" value="1" style="width:auto" /> Deep (stronger model, higher cost)
              </label>
              <div>
                <button disabled={!items.length}>Start investigation</button>
              </div>
            </form>
          )}
        </Card>

        {report && (
          <Card
            title={
              <span class="row between">
                <span>Latest report</span>
                <span class="row small">
                  <a href={`/admin/files/${latest!.report_r2_key}`}>Download .md</a>
                  {latest!.report_drive_id && <a href={driveUrl(latest!.report_drive_id)}>Google Doc</a>}
                </span>
              </span>
            }
          >
            <pre class="box">{report}</pre>
          </Card>
        )}

        <Card title={`Items (${items.length})`}>
          {items.length ? (
            <table>
              <tbody>
                {items.map((i, n) => (
                  <tr>
                    <td class="muted small" style="width:110px">
                      {n + 1}. <Badge>{i.kind}</Badge>
                      <div>{when(i.created_at)}</div>
                    </td>
                    <td>
                      {i.forward_from && <div class="muted small">from {i.forward_from}</div>}
                      <div style="white-space:pre-wrap">{i.text}</div>
                      {i.r2_key && (
                        <a class="small" href={`/admin/files/${i.r2_key}`}>
                          Original file
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No items. Post messages in the client's Telegram topic.</Empty>
          )}
        </Card>

        <Card title="Runs">
          {runs.length ? (
            <table>
              <thead>
                <tr>
                  <th>Started</th>
                  <th>Status</th>
                  <th class="num">Cost</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr>
                    <td>{when(r.started_at)}</td>
                    <td>
                      <Status value={r.status} />
                      {r.deleted_at && <span class="muted small"> · session deleted</span>}
                    </td>
                    <td class="num">{usd(r.cost_usd)}</td>
                    <td class="muted small">{r.error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>Not investigated yet.</Empty>
          )}
        </Card>
      </>,
    );
  });

  app.post("/cases/:id/investigate", async (c) => {
    const id = Number(c.req.param("id"));
    const db = Db.from(c.env);
    const kase = await db.getCase(id);
    const client = kase && (await db.client(kase.client_slug));
    if (!kase || !client)
      return back(c, `/admin/cases/${id}`, "Case or client not found (inactive clients can't be investigated).", false);
    const form = await c.req.formData();
    await startInvestigation(
      c.env,
      db,
      client,
      kase,
      { chatId: Number(c.env.OWNER_TELEGRAM_ID), threadId: client.topic_id },
      { hint: String(form.get("hint") ?? "").trim() || undefined, deep: form.get("deep") === "1" },
    );
    return back(c, `/admin/cases/${id}`, "Investigation started. Progress is posted in the client's Telegram topic.");
  });

  app.post("/cases/:id/stop", async (c) => {
    const id = Number(c.req.param("id"));
    const runId = String((await c.req.formData()).get("run") ?? "");
    if (runId) await c.env.AGENT_RUN.get(c.env.AGENT_RUN.idFromName(runId)).stop();
    return back(c, `/admin/cases/${id}`, "Stopping. The session will be deleted.");
  });

  app.post("/cases/:id/close", async (c) => {
    const id = Number(c.req.param("id"));
    await Db.from(c.env).setCaseStatus(id, "closed");
    return back(c, `/admin/cases/${id}`, "Case closed.");
  });

  app.post("/cases/:id/purge", async (c) => {
    const id = Number(c.req.param("id"));
    const keys = await Db.from(c.env).purgeCase(id);
    if (keys.length) await c.env.FILES.delete(keys);
    return back(c, `/admin/cases/${id}`, "Messages and files deleted. Reports are kept.");
  });
}
