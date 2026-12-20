import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync } from "node:fs";

const MAX_BYTES = 4800;
const TEMP = ".secrets.tmp.json";
const config = JSON.parse(readFileSync("apps.config.json", "utf8"));

const chunks = [[]];
for (const app of config.apps) {
  const current = chunks.at(-1);
  if (current.length && Buffer.byteLength(JSON.stringify([...current, app])) > MAX_BYTES) chunks.push([app]);
  else current.push(app);
}

const chatIds = (config.telegram.chatIds ?? []).map((id) => String(id).trim()).filter(Boolean);
if (!chatIds.length) throw new Error("telegram.chatIds must contain at least one chat ID");
const reportMode = config.reportMode ?? "changes";
if (!["changes", "all"].includes(reportMode)) throw new Error('reportMode must be "changes" or "all"');
const sites = (config.cloudflare?.sites ?? []).map((site) => ({ name: site.name, siteTag: site.siteTag }));
for (const site of sites) {
  if (!site.name || !site.siteTag) throw new Error("cloudflare.sites entries need name and siteTag");
}

let gscSecrets = {};
if (config.searchConsole) {
  const gsc = config.searchConsole;
  const gscSites = (gsc.sites ?? []).map((site) => ({ name: site.name, siteUrl: site.siteUrl }));
  if (!gscSites.length) throw new Error("searchConsole.sites must contain at least one entry");
  for (const site of gscSites) {
    if (!site.name || !site.siteUrl) throw new Error("searchConsole.sites entries need name and siteUrl");
  }
  if (!gsc.oauthClientFile) {
    throw new Error('searchConsole.oauthClientFile is required (path to the Google OAuth "Desktop app" client JSON)');
  }
  const client = readOauthClient(gsc.oauthClientFile);
  let token;
  try {
    token = JSON.parse(readFileSync("gsc-token.json", "utf8"));
  } catch (error) {
    throw new Error('Cannot read gsc-token.json; run "npm run gsc-auth" first: ' + error.message);
  }
  if (!token.refresh_token) throw new Error("gsc-token.json has no refresh_token; run \"npm run gsc-auth\" again");
  gscSecrets = {
    GSC_OAUTH_CLIENT_ID: client.client_id,
    GSC_OAUTH_CLIENT_SECRET: client.client_secret,
    GSC_REFRESH_TOKEN: token.refresh_token,
    GSC_SITES: JSON.stringify(gscSites),
  };
}

function readOauthClient(file) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read searchConsole.oauthClientFile "${file}": ${error.message}`);
  }
  const client = raw.installed ?? raw.web ?? raw;
  if (!client.client_id || !client.client_secret) {
    throw new Error("searchConsole.oauthClientFile must be a Google OAuth client JSON with client_id and client_secret");
  }
  return client;
}

const secrets = {
  TELEGRAM_BOT_TOKEN: config.telegram.botToken,
  TELEGRAM_CHAT_IDS: JSON.stringify(chatIds),
  REPORT_MODE: reportMode,
  ADMIN_KEY: config.adminKey,
  APPS_COUNT: String(chunks.length),
  ...Object.fromEntries(chunks.map((chunk, i) => [`APPS_${i}`, JSON.stringify(chunk)])),
  ...(config.cloudflare
    ? {
        CLOUDFLARE_API_TOKEN: config.cloudflare.apiToken,
        CLOUDFLARE_ACCOUNT_ID: config.cloudflare.accountId,
        SITES: JSON.stringify(sites),
      }
    : {}),
  ...gscSecrets,
};

try {
  writeFileSync(TEMP, JSON.stringify(secrets));
  execSync(`npx wrangler secret bulk ${TEMP}`, { stdio: "inherit" });
} finally {
  rmSync(TEMP, { force: true });
}
