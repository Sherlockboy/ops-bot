import type { Child } from "hono/jsx";
import { Card, Field, Flash, Page } from "../../src/ui/components";

export const STEPS = [
  { id: "telegram", title: "Telegram bot" },
  { id: "claude", title: "Claude API" },
  { id: "integrations", title: "Integrations" },
  { id: "google", title: "Google Drive" },
  { id: "cloudflare", title: "Cloudflare" },
  { id: "deploy", title: "Deploy" },
  { id: "done", title: "Finish" },
] as const;

export type StepId = (typeof STEPS)[number]["id"];
export type StepState = Record<StepId, "done" | "todo" | "optional">;

export async function wizardPage(opts: {
  step: StepId;
  state: StepState;
  flash: { ok: boolean; message: string | null };
  body: Child;
}): Promise<string> {
  const index = STEPS.findIndex((s) => s.id === opts.step);
  const current = STEPS[index]!;
  const prev = STEPS[index - 1];
  const next = STEPS[index + 1];
  const page = (
    <Page
      title={current.title}
      brand="ops-bot setup"
      assets="/assets"
      crumb={
        <>
          Setup › <b>{current.title}</b>
        </>
      }
      actions={<span class="faint small">{`Step ${index + 1} of ${STEPS.length}`}</span>}
      sidebar={STEPS.map((s) => (
        <a href={`/step/${s.id}`} class={`step ${s.id === opts.step ? "on" : ""} ${opts.state[s.id] === "done" ? "done" : ""}`}>
          <span class="dot">✓</span>
          {s.title}
          {opts.state[s.id] === "optional" && <span class="opt">Optional</span>}
        </a>
      ))}
    >
      <div style="max-width:680px">
        <Flash {...opts.flash} />
        {opts.body}
        <div class="row between" style="margin-top:4px">
          {prev ? (
            <a class="button ghost" href={`/step/${prev.id}`}>
              ← {prev.title}
            </a>
          ) : (
            <span />
          )}
          {next && (
            <a class="button ghost" href={`/step/${next.id}`}>
              {next.title} →
            </a>
          )}
        </div>
      </div>
    </Page>
  );
  return `<!doctype html>${await page.toString()}`;
}

export { Log, Result, Secret, Section, Tested } from "../../src/ui/forms";
