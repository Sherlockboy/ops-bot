import type { Child, PropsWithChildren } from "hono/jsx";
import { HTMX_VERSION } from "./htmx";
import { CSS, SHORTCUTS_JS } from "./styles";

export type IconName = "home" | "users" | "inbox" | "book" | "chart" | "gear" | "logout";

// 16px stroke icons, drawn for this project.
const ICONS: Record<IconName, string> = {
  home: "M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H10V10H6v3.5H3a.5.5 0 0 1-.5-.5z",
  users:
    "M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M1.5 13.5c0-2.2 2-3.5 4.5-3.5s4.5 1.3 4.5 3.5M11 3a2.3 2.3 0 0 1 0 4.4M12.5 10c1.2.4 2 1.4 2 3.5",
  inbox: "M2 9.5 4 3h8l2 6.5V13H2zM2 9.5h3.5l1 1.5h3l1-1.5H14",
  book: "M3 2.5h7.5a2 2 0 0 1 2 2V13.5H5a2 2 0 0 1-2-2zM3 11.5a2 2 0 0 1 2-2h7.5",
  chart: "M2.5 13.5h11M4.5 11V8M8 11V4.5M11.5 11V6.5",
  gear: "M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4",
  logout: "M6 2.5H3.5v11H6M10 5l3 3-3 3M13 8H6",
};

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Shortcut: press g then this key. */
  key?: string;
}

/**
 * Full HTML page: sidebar on the left, a top bar with the page name, and content.
 * `assets` is where the app serves htmx.js. Pass `sidebar` to replace the nav (the wizard uses it for steps).
 */
export function Page(
  props: PropsWithChildren<{
    title: string;
    brand: string;
    assets: string;
    nav?: NavItem[];
    active?: string;
    sidebar?: Child;
    sidebarFooter?: Child;
    crumb?: Child;
    actions?: Child;
    /** Turn links and forms into htmx requests for faster navigation. */
    boost?: boolean;
  }>,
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
        <script dangerouslySetInnerHTML={{ __html: SHORTCUTS_JS }} />
      </head>
      <body hx-boost={props.boost ? "true" : undefined}>
        <div class="shell">
          <aside class="sidebar">
            <div class="brand">
              <span class="mark">O</span>
              {props.brand}
            </div>
            {props.sidebar ??
              props.nav?.map((n) => (
                <a href={n.href} class={`nav-item ${props.active === n.href ? "on" : ""}`} data-key={n.key}>
                  <Icon name={n.icon} />
                  {n.label}
                  {n.key && <kbd>{`G ${n.key.toUpperCase()}`}</kbd>}
                </a>
              ))}
            <div class="spacer" />
            {props.sidebarFooter}
          </aside>
          <div class="content">
            <div class="topbar">
              <span class="crumb">{props.crumb ?? <b>{props.title}</b>}</span>
              {props.actions && <div class="actions">{props.actions}</div>}
            </div>
            <main>{props.children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}

/** A centered single-panel page with no navigation, for login screens. */
export function BarePage(props: PropsWithChildren<{ title: string; brand: string }>) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <link rel="icon" href="data:," />
        <title>{`${props.title} · ${props.brand}`}</title>
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
      </head>
      <body>
        <div style="max-width:380px;margin:12vh auto 0;padding:0 16px">
          <div class="brand" style="justify-content:center;padding-bottom:20px">
            <span class="mark">O</span>
            {props.brand}
          </div>
          {props.children}
        </div>
      </body>
    </html>
  );
}

/** Page heading with optional subtitle and actions on the right. */
export function Title({ title, sub, actions }: { title: Child; sub?: Child; actions?: Child }) {
  return (
    <div class="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p class="sub">{sub}</p>}
      </div>
      {actions && <div class="row">{actions}</div>}
    </div>
  );
}

/** A panel. `flush` removes padding so a table can sit edge to edge. */
export function Card(props: PropsWithChildren<{ title?: Child; actions?: Child; flush?: boolean }>) {
  return (
    <section class="card">
      {(props.title || props.actions) && (
        <div class="card-head">
          <h2>{props.title}</h2>
          {props.actions && <div class="row">{props.actions}</div>}
        </div>
      )}
      <div class={`card-body ${props.flush ? "flush" : ""}`}>{props.children}</div>
    </section>
  );
}

export function Stat({ label, value, children }: PropsWithChildren<{ label: string; value: Child }>) {
  return (
    <div class="stat">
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

/** Status shown as a small circle and a word, e.g. a half-filled amber circle for "running". */
export function Status({ value }: { value: string }) {
  return (
    <span class={`status ${value}`}>
      <i />
      {value}
    </span>
  );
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
  if (min < 60) return `${min}m ago`;
  if (min < 1440) return `${Math.round(min / 60)}h ago`;
  return new Date(ms).toISOString().slice(0, 10);
}
