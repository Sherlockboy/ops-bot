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

/** A secret input: shows that a value is saved without printing it. */
export function Secret(props: { label: string; name: string; saved: boolean; hint?: Child; placeholder?: string }) {
  return (
    <Field
      label={props.label}
      name={props.name}
      type="password"
      placeholder={props.saved ? "Saved — leave empty to keep" : props.placeholder}
      hint={props.hint}
    />
  );
}

/** A "Test" button that posts the given fields and shows the result under it. */
export function TestButton({ check, fields }: { check: string; fields: string[] }) {
  return (
    <div class="test">
      <button
        type="button"
        class="ghost"
        hx-post={`/check/${check}`}
        hx-include={fields.map((f) => `[name=${f}]`).join(",")}
        hx-target={`#check-${check}`}
      >
        Test
      </button>
      <span id={`check-${check}`} class="result" />
    </div>
  );
}

/** A field with its Test button on the right. */
export function Tested({ children, check, fields }: { children: Child; check: string; fields: string[] }) {
  return (
    <div class="inline">
      <div>{children}</div>
      <TestButton check={check} fields={fields} />
    </div>
  );
}

export function Result({ ok, message }: { ok: boolean; message: string }) {
  return <span class={`result ${ok ? "good" : "bad"}`}>{message}</span>;
}

export function Log({ ok, log }: { ok: boolean; log: string }) {
  return (
    <div style="margin-top:12px">
      <Result ok={ok} message={ok ? "Done." : "Failed. See the output below."} />
      <pre class="box" style="margin-top:8px">
        {log}
      </pre>
    </div>
  );
}

export function Section(props: { title: string; children: Child }) {
  return <Card title={props.title}>{props.children}</Card>;
}
