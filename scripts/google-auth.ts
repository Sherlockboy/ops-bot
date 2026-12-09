// One-time Google sign-in. Opens a consent URL, catches the redirect on localhost,
// and saves the refresh token to .dev.vars.
import { createServer } from "node:http";
import { fail, ok, readVars, requireVars, writeVars } from "./lib";

// Read all of Drive; write only files and folders this app creates.
const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/drive.file"];

const vars = readVars();
requireVars(vars, "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET");

const PORT = 53682;
const redirectUri = `http://127.0.0.1:${PORT}/callback`;
const state = crypto.randomUUID();

const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
authUrl.search = new URLSearchParams({
  client_id: vars.GOOGLE_CLIENT_ID!,
  redirect_uri: redirectUri,
  response_type: "code",
  scope: GOOGLE_SCOPES.join(" "),
  access_type: "offline",
  prompt: "consent",
  state,
}).toString();

console.log(`Open this URL and sign in with the Google account the bot should use:\n\n${authUrl}\n`);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", redirectUri);
  if (url.pathname !== "/callback") return res.writeHead(404).end();
  if (url.searchParams.get("state") !== state) return res.writeHead(400).end("State mismatch");
  const code = url.searchParams.get("code");
  if (!code) return res.writeHead(400).end(url.searchParams.get("error") ?? "No code");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: vars.GOOGLE_CLIENT_ID!,
      client_secret: vars.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const tokens = (await tokenRes.json()) as { refresh_token?: string; error_description?: string };
  res.writeHead(200, { "content-type": "text/plain" }).end("Done. You can close this tab.");
  server.close();

  if (!tokens.refresh_token) fail(`No refresh token returned: ${tokens.error_description ?? "unknown error"}`);
  writeVars({ GOOGLE_REFRESH_TOKEN: tokens.refresh_token });
  ok("Saved GOOGLE_REFRESH_TOKEN to .dev.vars");
});

server.listen(PORT, "127.0.0.1");
