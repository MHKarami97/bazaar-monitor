import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";

const TOKEN_FILE = "gsc-token.json";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

async function main() {
  let config;
  try {
    config = JSON.parse(readFileSync("apps.config.json", "utf8"));
  } catch (error) {
    throw new Error(`Cannot read apps.config.json: ${error.message}`);
  }
  const clientFile = config.searchConsole?.oauthClientFile;
  if (!clientFile) {
    throw new Error('Set searchConsole.oauthClientFile in apps.config.json to the downloaded Google OAuth "Desktop app" client JSON');
  }
  let raw;
  try {
    raw = JSON.parse(readFileSync(clientFile, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read searchConsole.oauthClientFile "${clientFile}": ${error.message}`);
  }
  const client = raw.installed ?? raw.web ?? raw;
  if (!client.client_id || !client.client_secret) {
    throw new Error(`${clientFile} must be a Google OAuth client JSON with client_id and client_secret`);
  }

  const state = randomBytes(16).toString("hex");
  let resolveCode;
  let rejectCode;
  const codePromise = new Promise((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname !== "/callback") {
      res.writeHead(404);
      res.end();
      return;
    }
    const error = url.searchParams.get("error");
    const code = url.searchParams.get("code");
    const returnedState = url.searchParams.get("state");
    if (error) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h3>Authorization failed. You can close this tab.</h3>");
      rejectCode(new Error(`Google authorization failed: ${error}`));
      return;
    }
    if (returnedState !== state || !code) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h3>Invalid OAuth callback.</h3>");
      rejectCode(new Error("Invalid OAuth callback (state or code mismatch)"));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<h3>Done. You can close this tab and return to the terminal.</h3>");
    resolveCode(code);
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  const redirectUri = `http://127.0.0.1:${port}/callback`;

  const authUrl = new URL(AUTH_URL);
  authUrl.search = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();

  console.log("Open this URL in your browser and sign in with the Google account that owns the Search Console property:\n");
  console.log(authUrl.toString());
  console.log("");
  openBrowser(authUrl.toString());

  try {
    const code = await codePromise;
    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: client.client_id,
        client_secret: client.client_secret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }).toString(),
    });
    const body = await response.text();
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      throw new Error(`Google token HTTP ${response.status}: invalid JSON`);
    }
    if (!response.ok || !data.refresh_token) {
      const detail = data.error_description ?? data.error ?? body;
      const hint = response.ok && !data.refresh_token ? " (no refresh_token returned; remove the app's access at myaccount.google.com/permissions and retry)" : "";
      throw new Error(`Google token HTTP ${response.status}: ${detail}${hint}`);
    }
    writeFileSync(
      TOKEN_FILE,
      JSON.stringify({ refresh_token: data.refresh_token, scope: data.scope, obtained_at: new Date().toISOString() }, null, 2),
    );
    console.log(`Saved ${TOKEN_FILE}. Now run: npm run secrets`);
  } finally {
    server.close();
  }
}

function openBrowser(url) {
  try {
    const [command, args] =
      process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : process.platform === "darwin"
          ? ["open", [url]]
          : ["xdg-open", [url]];
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    // The URL is already printed; the user can open it manually.
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
