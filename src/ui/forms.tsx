// Form pieces shared by the web setup and the CLI wizard.
import type { Child } from "hono/jsx";
import { Card, Field } from "./components";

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

/** A "Test" button that posts the given fields to `${base}/${check}` and shows the result under it. */
export function TestButton({ check, fields, base = "/check" }: { check: string; fields: string[]; base?: string }) {
  return (
    <div class="test">
      <button
        type="button"
        class="ghost"
        hx-post={`${base}/${check}`}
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
export function Tested({ children, check, fields, base }: { children: Child; check: string; fields: string[]; base?: string }) {
  return (
    <div class="inline">
      <div>{children}</div>
      <TestButton check={check} fields={fields} base={base} />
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
