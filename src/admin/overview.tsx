import { Db } from "../lib/db";
import { googleEnabled } from "../lib/google";
import { enabledMcpServers } from "../lib/mcp-servers";
import { usageSummary } from "../lib/usage";
import { Badge, Card, Empty, Meter, Stat, Status, usd, when } from "../ui/components";
import { render, type AdminContext } from "./app";

export async function overview(c: AdminContext) {
  const db = Db.from(c.env);
  const [counts, usage, active, cases] = await Promise.all([
    db.counts(),
    usageSummary(c.env),
    db.activeRuns(),
    db.listCases({ limit: 8 }),
  ]);
  const enabled = new Set(enabledMcpServers(c.env as unknown as Record<string, string>, c.env.PUBLIC_URL).map((s) => s.name));
  const integrations = [
    ["Linear", enabled.has("linear")],
    ["Sentry", enabled.has("sentry")],
    ["GitHub", enabled.has("github")],
    ["GitLab", Boolean(c.env.GITLAB_TOKEN)],
    ["Google Drive", googleEnabled(c.env)],
  ] as const;

  return render(
    c,
    "Overview",
    "/admin",
    <>
      <div class="grid">
        <Stat
          label={`Credit used since ${usage.since.toISOString().slice(0, 10)}`}
          value={`${usd(usage.total)} / $${usage.credit}`}
        >
          <Meter share={usage.share} />
        </Stat>
        <Stat label="Open cases" value={counts.openCases} />
        <Stat label="Reports" value={counts.reports} />
        <Stat label="Knowledge base items" value={counts.kbItems} />
      </div>

      <Card title="Running" flush>
        {active.length ? (
          <table>
            <tbody>
              {active.map((r) => (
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
                  <td class="num muted">{when(r.started_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No investigations running.</Empty>
        )}
      </Card>

      <Card
        title="Recent cases"
        actions={
          <a class="link small" href="/admin/cases">
            View all
          </a>
        }
        flush
      >
        {cases.length ? (
          <table>
            <tbody>
              {cases.map((k) => (
                <tr>
                  <td>
                    <a href={`/admin/cases/${k.id}`}>
                      <span class="id">#{k.id}</span>
                      <span class="title">{k.title ?? "Untitled"}</span>
                    </a>
                  </td>
                  <td class="muted">{k.client_slug}</td>
                  <td>
                    <Status value={k.status} />
                  </td>
                  <td class="num muted">{when(k.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No cases yet. Forward an issue into a client's topic in Telegram.</Empty>
        )}
      </Card>

      <Card title="Integrations">
        <div class="row">
          {integrations.map(([name, on]) => (
            <Badge tone={on ? "good" : undefined}>{name}</Badge>
          ))}
        </div>
        <p class="sub small" style="margin-top:10px">
          An integration is on when its token is set. Change tokens with <code>npm run setup</code>.
        </p>
      </Card>
    </>,
  );
}
