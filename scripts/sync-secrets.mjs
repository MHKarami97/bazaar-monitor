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

const secrets = {
  TELEGRAM_BOT_TOKEN: config.telegram.botToken,
  TELEGRAM_CHAT_IDS: JSON.stringify(chatIds),
  REPORT_MODE: reportMode,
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
