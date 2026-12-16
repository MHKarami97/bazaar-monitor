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

const usernames = (config.telegram.usernames ?? [])
  .map((u) => String(u).trim().replace(/^@/, "").toLowerCase())
  .filter(Boolean);
if (!usernames.length) throw new Error("telegram.usernames must contain at least one username");
if (!config.telegram.webhookSecret) throw new Error("telegram.webhookSecret is required");
if (!/^[A-Za-z0-9_-]{1,256}$/.test(config.telegram.webhookSecret))
  throw new Error("telegram.webhookSecret must be 1-256 characters using only letters, digits, '_' or '-'");

const secrets = {
  TELEGRAM_BOT_TOKEN: config.telegram.botToken,
  TELEGRAM_USERNAMES: JSON.stringify(usernames),
  TELEGRAM_WEBHOOK_SECRET: config.telegram.webhookSecret,
  ADMIN_KEY: config.adminKey,
  APPS_COUNT: String(chunks.length),
  ...Object.fromEntries(chunks.map((chunk, i) => [`APPS_${i}`, JSON.stringify(chunk)])),
};

try {
  writeFileSync(TEMP, JSON.stringify(secrets));
  execSync(`npx wrangler secret bulk ${TEMP}`, { stdio: "inherit" });
} finally {
  rmSync(TEMP, { force: true });
}
