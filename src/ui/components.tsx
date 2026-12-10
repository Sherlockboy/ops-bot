import type { Child, PropsWithChildren } from "hono/jsx";
import { CSS } from "./styles";

import { HTMX_VERSION } from "./htmx";

export interface NavItem {
  href: string;
  label: string;
}

/** Full HTML page. `assets` is the path where the app serves htmx.js (see HTMX_JS). */
export function Page(
  props: PropsWithChildren<{ title: string; brand: string; assets: string; nav?: NavItem[]; active?: string; right?: Child }>,
) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <link rel="icon" href="data:," />
        <title>{`${props.title} · ${props.brand}`}</title>
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
        <script src={`${props.assets}/htmx.js?v=${HTMX_VERSION}`} defer />
      </head>
      <body>
        <header class="top">
          <span class="brand">{props.brand}</span>
          <nav>
            {props.nav?.map((n) => (
              <a href={n.href} class={props.active === n.href ? "on" : undefined}>
                {n.label}
              </a>
            ))}
          </nav>
          {props.right}
        </header>
        <main>{props.children}</main>
      </body>
    </html>
  );
}

export function Title({ title, sub, actions }: { title: string; sub?: Child; actions?: Child }) {
  return (
    <div class="row between" style="margin-bottom:20px;align-items:flex-start">
      <div>
        <h1>{title}</h1>
        {sub && (
          <p class="sub" style="margin:0">
            {sub}
          </p>
        )}
      </div>
      {actions && <div class="row">{actions}</div>}
    </div>
  );
}

export function Card(props: PropsWithChildren<{ title?: Child; class?: string }>) {
  return (
    <section class={`card ${props.class ?? ""}`}>
      {props.title && <h2>{props.title}</h2>}
      {props.children}
    </section>
  );
}

export function Stat({ label, value, children }: PropsWithChildren<{ label: string; value: Child }>) {
  return (
    <div class="card stat">
      <div class="label">{label}</div>
      <div class="value">{value}</div>
      {children}
    </div>
  );
}

export function Meter({ share }: { share: number }) {
  const pct = Math.min(100, Math.round(share * 100));
  return (
    <div class={`bar ${share >= 0.9 ? "bad" : share >= 0.7 ? "warn" : ""}`}>
      <span style={`width:${pct}%`} />
    </div>
  );
}

export type Tone = "good" | "warn" | "bad" | "accent" | undefined;

export function Badge({ tone, children }: PropsWithChildren<{ tone?: Tone }>) {
  return <span class={`badge ${tone ?? ""}`}>{children}</span>;
}

const STATUS_TONES: Record<string, Tone> = {
  open: "accent",
  investigating: "warn",
  reported: "good",
  closed: undefined,
  starting: "warn",
  running: "warn",
  collecting: "warn",
  done: "good",
  failed: "bad",
  deleted: undefined,
};

export function Status({ value }: { value: string }) {
  return <Badge tone={STATUS_TONES[value]}>{value}</Badge>;
}

export function Empty({ children }: PropsWithChildren) {
  return <div class="empty">{children}</div>;
}

export function Flash({ ok, message }: { ok?: boolean; message?: string | null }) {
  if (!message) return null;
  return <div class={`flash ${ok === false ? "bad" : "good"}`}>{message}</div>;
}

export function Field(props: {
  label: string;
  name: string;
  value?: string | number | null;
  type?: string;
  placeholder?: string;
  hint?: Child;
  required?: boolean;
  textarea?: boolean;
  autocomplete?: string;
}) {
  return (
    <label>
      {props.label}
      {props.textarea ? (
        <textarea name={props.name} placeholder={props.placeholder} required={props.required}>
          {props.value ?? ""}
        </textarea>
      ) : (
        <input
          name={props.name}
          type={props.type ?? "text"}
          value={props.value === null || props.value === undefined ? "" : String(props.value)}
          placeholder={props.placeholder}
          required={props.required}
          autocomplete={props.autocomplete ?? "off"}
        />
      )}
      {props.hint && <span class="hint">{props.hint}</span>}
    </label>
  );
}

export const usd = (n: number) => `$${n.toFixed(2)}`;

export function when(ms: number | null | undefined): string {
  if (!ms) return "—";
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  return new Date(ms).toISOString().slice(0, 10);
}
