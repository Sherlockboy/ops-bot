import type { Hono } from "hono";
import { cleanupSessions } from "../cron";
import { Db } from "../lib/db";
import { usageSummary } from "../lib/usage";
import { Card, Empty, Flash, Meter, Stat, Status, usd, when } from "../ui/components";
import { back, flashOf, render, type AdminContext, type AdminEnv } from "./app";

async function liveSessions(c: AdminContext) {
  const runs = await Db.from(c.env).activeRuns();
  return (
    <div id="live" hx-get="/admin/usage/live" hx-trigger="every 10s" hx-swap="outerHTML">
      {runs.length ? (
        <table>
          <tbody>
            {runs.map((r) => (
              <tr>
                <td>
                  <a href={`/admin/cases/${r.case_id}`}>
                    <span class="id">#{r.case_id}</span>
                    <span class="title">{r.client_slug}</span>
                  </a>
                </td>
                <td>
                  <Status value={r.status} />
                </td>
                <td class="muted">Started {when(r.started_at)}</td>
                <td class="num">
                  <form
                    method="post"
                    action={`/admin/usage/stop/${r.id}`}
                    hx-confirm="Stop this investigation and delete its session?"
                  >
                    <button class="danger">Stop</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty>No sessions running.</Empty>
      )}
    </div>
  );
}

export function usageRoutes(app: Hono<AdminEnv>) {
  app.get("/usage", async (c) => {
    const kind = c.req.query("kind") || undefined;
    const [usage, runs, live] = await Promise.all([usageSummary(c.env), Db.from(c.env).recentRuns({ kind }), liveSessions(c)]);
    return render(
      c,
      "Usage",
      "/admin/usage",
      <>
        <Flash {...flashOf(c)} />
        <div class="grid">
          <Stat
            label={`Credit used since ${usage.since.toISOString().slice(0, 10)}`}
            value={`${usd(usage.total)} / $${usage.credit}`}
          >
            <Meter share={usage.share} />
          </Stat>
          <Stat label="Investigations" value={usd(usage.investigate)} />
          <Stat label="Questions" value={usd(usage.ask)} />
          <Stat label="Screenshots" value={usd(usage.ingest)} />
        </div>
        <p class="sub small" style="margin:-4px 0 14px">
          Estimates from this bot's own runs. The Claude Console shows the exact figures.
        </p>

        <Card
          title="Agent sessions"
          actions={
            <form method="post" action="/admin/usage/cleanup">
              <button class="ghost">Run cleanup now</button>
            </form>
          }
          flush
        >
          {live}
        </Card>

        <Card
          title="Runs"
          actions={
            <span class="row small">
              {["", "investigate", "ask", "ingest"].map((k) => (
                <a
                  href={k ? `/admin/usage?kind=${k}` : "/admin/usage"}
                  style={k === (kind ?? "") ? "font-weight:650" : undefined}
                >
                  {k || "all"}
                </a>
              ))}
            </span>
          }
          flush
        >
          {runs.length ? (
            <table>
              <thead>
                <tr>
                  <th>Kind</th>
                  <th>Client</th>
                  <th>Status</th>
                  <th class="num">Cost</th>
                  <th class="num">Started</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr>
                    <td>
                      {r.case_id ? (
                        <a href={`/admin/cases/${r.case_id}`}>
                          <span class="title">{r.kind}</span> <span class="id">#{r.case_id}</span>
                        </a>
                      ) : (
                        r.kind
                      )}
                    </td>
                    <td class="muted">{r.client_slug ?? "—"}</td>
                    <td>
                      <Status value={r.status} />
                    </td>
                    <td class="num">{usd(r.cost_usd)}</td>
                    <td class="num muted">{when(r.started_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No runs yet.</Empty>
          )}
        </Card>
      </>,
    );
  });

  app.get("/usage/live", async (c) => c.html(await (await liveSessions(c)).toString()));

  app.post("/usage/stop/:runId", async (c) => {
    await c.env.AGENT_RUN.get(c.env.AGENT_RUN.idFromName(c.req.param("runId"))).stop();
    return back(c, "/admin/usage", "Stopping. The session will be deleted.");
  });

  app.post("/usage/cleanup", async (c) => {
    await cleanupSessions(c.env);
    return back(c, "/admin/usage", "Cleanup finished. Any stale sessions were deleted and reported in Telegram.");
  });
}
