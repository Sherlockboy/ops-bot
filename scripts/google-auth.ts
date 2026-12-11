// One-time Google sign-in from the terminal. The setup wizard does the same in the browser.
import { createServer } from "node:http";
import { exchangeGoogleCode, googleAuthUrl } from "../src/lib/google-oauth";
import { fail, ok, readVars, requireVars, writeVars } from "./lib";

const vars = readVars();
requireVars(vars, "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET");

const PORT = 53682;
const redirectUri = `http://127.0.0.1:${PORT}/callback`;
const state = crypto.randomUUID();

console.log(
  `Open this URL and sign in with the Google account the bot should use:\n\n${googleAuthUrl(vars.GOOGLE_CLIENT_ID!, redirectUri, state)}\n`,
);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", redirectUri);
  if (url.pathname !== "/callback") return res.writeHead(404).end();
  if (url.searchParams.get("state") !== state) return res.writeHead(400).end("State mismatch");
  const code = url.searchParams.get("code");
  if (!code) return res.writeHead(400).end(url.searchParams.get("error") ?? "No code");

  try {
    const refreshToken = await exchangeGoogleCode({
      code,
      clientId: vars.GOOGLE_CLIENT_ID!,
      clientSecret: vars.GOOGLE_CLIENT_SECRET!,
      redirectUri,
    });
    writeVars({ GOOGLE_REFRESH_TOKEN: refreshToken });
    res.writeHead(200, { "content-type": "text/plain" }).end("Done. You can close this tab.");
    ok("Saved GOOGLE_REFRESH_TOKEN to .dev.vars");
  } catch (e) {
    res.writeHead(500, { "content-type": "text/plain" }).end((e as Error).message);
    fail((e as Error).message);
  } finally {
    server.close();
  }
});

server.listen(PORT, "127.0.0.1");
