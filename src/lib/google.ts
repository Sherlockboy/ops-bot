import type { Env } from "../env";

export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

let cached: { token: string; expiresAt: number } | null = null;

export function googleEnabled(env: Env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN);
}

/** Returns a Google access token, refreshing it when it is close to expiry. */
export async function googleAccessToken(env: Env): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 120_000) return cached.token;
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      refresh_token: env.GOOGLE_REFRESH_TOKEN!,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Google token refresh failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return cached.token;
}

const FOLDER = "application/vnd.google-apps.folder";

/** Finds or creates a folder this app owns. With the drive.file scope the app can only write into folders it created. */
export async function ensureFolder(env: Env, name: string, parentId?: string): Promise<string> {
  const token = await googleAccessToken(env);
  const q = [
    `name = '${name.replace(/'/g, "\\'")}'`,
    `mimeType = '${FOLDER}'`,
    "trashed = false",
    "appProperties has { key='opsBot' and value='1' }",
    parentId && `'${parentId}' in parents`,
  ]
    .filter(Boolean)
    .join(" and ");
  const found = await fetch(`https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ q, fields: "files(id)" })}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!found.ok) throw new Error(`Drive search failed: ${found.status} ${await found.text()}`);
  const { files } = (await found.json()) as { files: { id: string }[] };
  if (files[0]) return files[0].id;

  const created = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      name,
      mimeType: FOLDER,
      appProperties: { opsBot: "1" },
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!created.ok) throw new Error(`Drive folder create failed: ${created.status} ${await created.text()}`);
  return ((await created.json()) as { id: string }).id;
}

/**
 * Uploads Markdown to Drive as a Google Doc (Drive converts it on upload).
 * Returns the file id and a link to open it.
 */
export async function uploadMarkdownAsDoc(
  env: Env,
  opts: { name: string; markdown: string; folderId?: string | null },
): Promise<{ id: string; url: string }> {
  const token = await googleAccessToken(env);
  const metadata = {
    name: opts.name,
    mimeType: "application/vnd.google-apps.document",
    ...(opts.folderId ? { parents: [opts.folderId] } : {}),
  };
  // Drive's multipart upload needs multipart/related, which FormData can't produce.
  const boundary = `ops-bot-${crypto.randomUUID()}`;
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    `--${boundary}`,
    "Content-Type: text/markdown; charset=UTF-8",
    "",
    opts.markdown,
    `--${boundary}--`,
    "",
  ].join("\r\n");

  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) throw new Error(`Drive upload failed: ${res.status} ${await res.text()}`);
  const file = (await res.json()) as { id: string; webViewLink: string };
  return { id: file.id, url: file.webViewLink };
}
