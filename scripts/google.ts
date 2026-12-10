// Google OAuth for a Desktop app client, shared by `npm run google:auth` and the setup wizard.

// Read all of Drive; write only files and folders this app creates.
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/drive.file"];

export function googleAuthUrl(clientId: string, redirectUri: string, state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  return url.toString();
}

/** Exchanges the authorization code for a refresh token. */
export async function exchangeGoogleCode(opts: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: opts.code,
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      redirect_uri: opts.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const tokens = (await res.json()) as { refresh_token?: string; error_description?: string; error?: string };
  if (!tokens.refresh_token)
    throw new Error(`No refresh token returned: ${tokens.error_description ?? tokens.error ?? "unknown error"}`);
  return tokens.refresh_token;
}
