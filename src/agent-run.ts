import { DurableObject } from "cloudflare:workers";
import type Anthropic from "@anthropic-ai/sdk";
import type { Env } from "./env";
import { buildBrief, formatProgress, parseRepos, REPO_MOUNT, reportSummary } from "./lib/brief";
import { anthropic } from "./lib/claude";
import { Db, type Run } from "./lib/db";
import { ensureFolder, googleEnabled, uploadMarkdownAsDoc } from "./lib/google";
import { addKbItem } from "./lib/kb";
import { centsToUsd } from "./lib/pricing";
import { withSettings } from "./lib/settings";
import { edit, sendFile, toBase64, type Target } from "./lib/telegram";

const POLL_MS = 15_000;
const MAX_IMAGES = 5;
const WATCHED_EVENTS = ["agent.tool_use", "agent.mcp_tool_use", "session.status_idle", "session.error"] as const;

interface State {
  runId: string;
  sessionId: string;
  startedAt: number;
  phase: "running" | "collecting" | "deleting" | "done";
  seenEvents: number;
  tools: Record<string, number>;
  /** session.status_idle events seen so far. */
  idleEvents: number;
  /** idleEvents when we interrupted; the interrupt itself adds one idle event. */
  idleAtInterrupt?: number;
  interruptedAt?: number;
  deleteAttempts: number;
  collectAttempts: number;
  reportSent: boolean;
  errors: string[];
}

export interface StartOptions {
  hint?: string;
  model?: string;
}

/**
 * Owns one Managed Agents session from creation to deletion.
 * An alarm polls the session, posts progress, collects the report and deletes
 * the session. A hard deadline deletes it no matter what.
 */
export class AgentRun extends DurableObject<Env> {
  /** env with saved settings applied; set at the start of every entry point. */
  private cfg!: Env;

  private async load() {
    this.cfg = await withSettings(this.env);
  }

  private get db() {
    return Db.from(this.cfg);
  }

  private get api() {
    return anthropic(this.cfg);
  }

  private minutes(name: "SESSION_MAX_MINUTES" | "SESSION_DELETE_MINUTES") {
    return Number(this.cfg[name]) * 60_000;
  }

  async start(runId: string, opts: StartOptions = {}) {
    await this.load();
    const run = (await this.db.run(runId))!;
    const kase = (await this.db.getCase(run.case_id!))!;
    const client = (await this.db.client(run.client_slug!))!;
    const items = await this.db.items(kase.id);

    const brief = buildBrief({
      client,
      kase,
      items,
      hint: opts.hint,
      gitlabHost: this.cfg.GITLAB_HOST,
      maxMinutes: Number(this.cfg.SESSION_MAX_MINUTES),
    });

    const images: Anthropic.Beta.Sessions.BetaManagedAgentsImageBlock[] = [];
    for (const item of items.filter((i) => i.kind === "photo" && i.r2_key).slice(-MAX_IMAGES)) {
      const obj = await this.cfg.FILES.get(item.r2_key!);
      if (!obj) continue;
      const data = toBase64(await obj.arrayBuffer());
      images.push({ type: "image", source: { type: "base64", media_type: item.media_type ?? "image/jpeg", data } });
    }

    const github = this.cfg.GITHUB_TOKEN ? parseRepos(client.repos).filter((r) => r.host === "github") : [];

    const session = await this.api.beta.sessions.create({
      agent: opts.model ? { type: "agent_with_overrides", id: this.cfg.AGENT_ID, model: opts.model } : this.cfg.AGENT_ID,
      environment_id: this.cfg.ENVIRONMENT_ID,
      vault_ids: [this.cfg.VAULT_ID],
      title: `Case #${kase.id} · ${client.name}`,
      metadata: { app: "ops-bot", run_id: runId },
      budget: {
        type: "limit",
        max_list_cost: { amount: String(Math.round(Number(this.cfg.SESSION_BUDGET_USD) * 100)), currency: "USD" },
      },
      resources: github.map((r) => ({
        type: "github_repository" as const,
        url: `https://github.com/${r.path}`,
        authorization_token: this.cfg.GITHUB_TOKEN,
        mount_path: `${REPO_MOUNT}/${r.path.split("/").pop()}`,
      })),
      initial_events: [{ type: "user.message", content: [{ type: "text", text: brief }, ...images] }],
    });

    const state: State = {
      runId,
      sessionId: session.id,
      startedAt: Date.now(),
      phase: "running",
      seenEvents: 0,
      tools: {},
      idleEvents: 0,
      deleteAttempts: 0,
      collectAttempts: 0,
      reportSent: false,
      errors: [],
    };
    await this.ctx.storage.put("state", state);
    await this.db.updateRun(runId, { status: "running", session_id: session.id });
    await this.db.setCaseStatus(kase.id, "investigating");
    await this.ctx.storage.setAlarm(Date.now() + POLL_MS);
  }

  /** Called by /stop: ends the run and deletes the session. */
  async stop() {
    await this.load();
    const state = await this.ctx.storage.get<State>("state");
    if (!state || state.phase === "done") return;
    state.errors.push("Stopped by user");
    await this.beginDelete(state);
  }

  async alarm() {
    await this.load();
    const state = await this.ctx.storage.get<State>("state");
    if (!state || state.phase === "done") return;

    try {
      if (Date.now() - state.startedAt >= this.minutes("SESSION_DELETE_MINUTES") && state.phase !== "deleting") {
        state.errors.push("Hit the session time limit");
        await this.beginDelete(state);
      } else if (state.phase === "deleting") {
        await this.tryDelete(state);
      } else {
        await this.poll(state);
      }
    } catch (e) {
      state.errors.push((e as Error).message);
      console.error("AgentRun alarm error", state.runId, e);
    }

    // poll/tryDelete may have moved the phase on; read it fresh rather than narrowed.
    if ((state.phase as State["phase"]) === "done") {
      await this.ctx.storage.deleteAll();
    } else {
      await this.ctx.storage.put("state", state);
      await this.ctx.storage.setAlarm(Date.now() + POLL_MS);
    }
  }

  private async poll(state: State) {
    const run = (await this.db.run(state.runId))!;
    const session = await this.api.beta.sessions.retrieve(state.sessionId);

    let index = 0;
    let lastIdle: string | undefined;
    for await (const event of this.api.beta.sessions.events.list(state.sessionId, {
      types: [...WATCHED_EVENTS],
      order: "asc",
      limit: 100,
    })) {
      if (index++ < state.seenEvents) continue;
      if (event.type === "agent.tool_use") state.tools[event.name] = (state.tools[event.name] ?? 0) + 1;
      if (event.type === "agent.mcp_tool_use") {
        state.tools[event.mcp_server_name] = (state.tools[event.mcp_server_name] ?? 0) + 1;
      }
      if (event.type === "session.status_idle") {
        state.idleEvents++;
        lastIdle = event.stop_reason.type;
      }
      if (event.type === "session.error") state.errors.push(errorMessage(event.error));
    }
    state.seenEvents = index;

    if (session.status === "terminated") {
      state.errors.push("Session terminated");
      return this.beginDelete(state);
    }

    const elapsed = Date.now() - state.startedAt;
    // After our time-up interrupt, wait for the idle that ends the agent's final turn.
    const finished = state.idleEvents >= (state.idleAtInterrupt === undefined ? 1 : state.idleAtInterrupt + 2);
    if (session.status === "idle" && finished) {
      if (lastIdle === "requires_action") state.errors.push("Agent asked for a tool confirmation; check permission policies");
      state.phase = "collecting";
      return this.collect(state, run, session);
    }

    if (elapsed >= this.minutes("SESSION_MAX_MINUTES") && !state.interruptedAt) {
      state.interruptedAt = Date.now();
      state.idleAtInterrupt = state.idleEvents;
      await this.api.beta.sessions.events.send(state.sessionId, {
        events: [
          { type: "user.interrupt" },
          {
            type: "user.message",
            content: [{ type: "text", text: "Time is up. Write the report now with what you have, then stop." }],
          },
        ],
      });
    }

    await this.updateStatus(run, `🔎 Investigating · ${formatProgress(elapsed, state.tools)}`);
  }

  private async collect(state: State, run: Run, session: Anthropic.Beta.Sessions.BetaManagedAgentsSession) {
    const markdown =
      (await this.readReport(state.sessionId)) ?? (state.collectAttempts >= 3 ? await this.lastMessage(state.sessionId) : null);
    if (!markdown) {
      state.collectAttempts++; // output files can appear a few seconds after the session goes idle
      return;
    }
    await this.deliver(state, run, markdown, centsToUsd(session.usage.list_cost?.amount));
    await this.beginDelete(state);
  }

  private async deliver(state: State, run: Run, markdown: string, costUsd: number) {
    const kase = (await this.db.getCase(run.case_id!))!;
    const client = (await this.db.client(run.client_slug!))!;
    const date = new Date().toISOString().slice(0, 10);
    const title = `Case ${kase.id} · ${client.name} · ${date}`;

    const r2Key = `reports/${kase.id}/${run.id}.md`;
    await this.cfg.FILES.put(r2Key, markdown, { httpMetadata: { contentType: "text/markdown" } });

    let driveUrl: string | undefined;
    let driveId: string | null = null;
    if (googleEnabled(this.cfg)) {
      try {
        const root = await ensureFolder(this.cfg, "Ops Bot Reports");
        const folderId = await ensureFolder(this.cfg, client.name, root);
        const doc = await uploadMarkdownAsDoc(this.cfg, { name: title, markdown, folderId });
        driveUrl = doc.url;
        driveId = doc.id;
      } catch (e) {
        state.errors.push(`Drive upload failed: ${(e as Error).message}`);
      }
    }

    await addKbItem(this.cfg, { namespace: client.slug, type: "report", title, body: markdown, source_url: driveUrl ?? null });
    await this.db.updateRun(run.id, {
      status: "done",
      report_r2_key: r2Key,
      report_drive_id: driveId,
      cost_usd: costUsd,
      ended_at: Date.now(),
    });
    await this.db.setCaseStatus(kase.id, "reported");

    const minutes = Math.round((Date.now() - state.startedAt) / 60_000);
    await this.updateStatus(run, `✅ Report ready · ${minutes} min · $${costUsd.toFixed(2)}`);
    const caption = [`📄 Case #${kase.id} · ${client.name}`, reportSummary(markdown), driveUrl && `Google Doc: ${driveUrl}`]
      .filter(Boolean)
      .join("\n\n");
    await sendFile(this.cfg, target(run), { name: `case-${kase.id}-report.md`, content: markdown }, caption, {
      inline_keyboard: [
        [
          { text: "Dig deeper", callback_data: `deep:${kase.id}` },
          { text: "Re-run", callback_data: `rerun:${kase.id}` },
          { text: "Close case", callback_data: `close:${kase.id}` },
        ],
      ],
    });
    state.reportSent = true;
  }

  /** Switches to deleting. Saves a partial report first if none was sent. */
  private async beginDelete(state: State) {
    const run = (await this.db.run(state.runId))!;
    if (!state.reportSent) {
      const partial = await this.readReport(state.sessionId).catch(() => null);
      if (partial) {
        await this.deliver(
          state,
          run,
          `> Partial report: ${state.errors.at(-1) ?? "stopped early"}.\n\n${partial}`,
          await this.cost(state),
        );
      } else {
        await this.db.updateRun(run.id, {
          status: "failed",
          error: state.errors.join("; "),
          ended_at: Date.now(),
          cost_usd: await this.cost(state),
        });
        await this.db.setCaseStatus(run.case_id!, "open");
        await this.updateStatus(run, `❌ Investigation ended without a report: ${state.errors.at(-1) ?? "unknown error"}`);
      }
    }
    state.phase = "deleting";
    await this.tryDelete(state);
  }

  /** Deletes the session and its files. A running session is interrupted first and retried on the next alarm. */
  private async tryDelete(state: State) {
    if (++state.deleteAttempts > 20) {
      // Give up here; the hourly cleanup cron keeps trying and reports to the owner.
      state.errors.push(`Couldn't delete session ${state.sessionId}`);
      state.phase = "done";
      return;
    }
    const session = await this.api.beta.sessions.retrieve(state.sessionId).catch(() => null);
    if (session?.status === "running" || session?.status === "rescheduling") {
      await this.api.beta.sessions.events.send(state.sessionId, { events: [{ type: "user.interrupt" }] });
      return;
    }
    if (session) {
      for await (const file of this.api.beta.files.list({ scope_id: state.sessionId })) {
        await this.api.beta.files.delete(file.id).catch(() => undefined);
      }
      await this.api.beta.sessions.delete(state.sessionId);
    }
    await this.db.updateRun(state.runId, { deleted_at: Date.now() });
    state.phase = "done";
  }

  private async readReport(sessionId: string): Promise<string | null> {
    for await (const file of this.api.beta.files.list({ scope_id: sessionId })) {
      if (file.filename === "report.md") {
        const res = await this.api.beta.files.download(file.id);
        return (await res.text()).trim() || null;
      }
    }
    return null;
  }

  /** Fallback when the agent answered in chat instead of writing the file. */
  private async lastMessage(sessionId: string): Promise<string | null> {
    const page = await this.api.beta.sessions.events.list(sessionId, { types: ["agent.message"], order: "desc", limit: 1 });
    const event = page.data[0];
    if (event?.type !== "agent.message") return null;
    const text = event.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("\n")
      .trim();
    return text || null;
  }

  private async cost(state: State): Promise<number> {
    const session = await this.api.beta.sessions.retrieve(state.sessionId).catch(() => null);
    return centsToUsd(session?.usage.list_cost?.amount);
  }

  private async updateStatus(run: Run, text: string) {
    if (run.chat_id && run.status_message_id) {
      await edit(this.cfg, run.chat_id, run.status_message_id, `Case #${run.case_id} · ${text}`).catch(() => undefined);
    }
  }
}

function target(run: Run): Target {
  return { chatId: run.chat_id!, threadId: run.thread_id };
}

function errorMessage(error: unknown): string {
  const e = error as { type?: string; message?: string };
  return e.message ?? e.type ?? "Unknown session error";
}
