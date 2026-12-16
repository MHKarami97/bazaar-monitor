import { DurableObject } from "cloudflare:workers";
import { BazaarClient, appUrl } from "./bazaar";
import { TelegramNotifier } from "./telegram";
import type { App, Env, Stats } from "./types";

const INTERVAL_MS = 12 * 60 * 60 * 1000;
const BATCH_DELAY_MS = 60 * 1000;
const BATCH_SIZE = 8; // keeps each run under the 50 subrequest limit of the free plan

interface Progress { index: number; lines: string[]; newReviews: number }

export class Monitor extends DurableObject<Env> {
  private readonly bazaar = new BazaarClient();
  private readonly telegram = new TelegramNotifier(this.env.TELEGRAM_BOT_TOKEN);
  private readonly usernames = parseUsernames(this.env.TELEGRAM_USERNAMES);

  async registerChat(username: string, chatId: number): Promise<void> {
    const normalized = normalizeUsername(username);
    if (!this.usernames.includes(normalized)) return;
    await this.ctx.storage.put(`telegram:chat:${normalized}`, chatId);
  }

  async runNow(): Promise<string> {
    const chatIds = await this.resolveChatIds();
    if (!chatIds.length) return "No Telegram chat registered. Send /start to the bot from an allowed username first.";
    await this.ctx.storage.setAlarm(Date.now() + 1000);
    return "Scheduled. Next runs repeat every 12 hours.";
  }

  async telegramStatus(): Promise<{ allowed: string[]; registered: string[] }> {
    const registered: string[] = [];
    for (const username of this.usernames) {
      if ((await this.ctx.storage.get<number>(`telegram:chat:${username}`)) != null) registered.push(username);
    }
    return { allowed: this.usernames, registered };
  }

  async nextRun(): Promise<string> {
    const time = await this.ctx.storage.getAlarm();
    return time ? new Date(time).toISOString() : "not scheduled";
  }

  async alarm(): Promise<void> {
    // Scheduled first so a crash cannot break the chain
    await this.ctx.storage.setAlarm(Date.now() + INTERVAL_MS);

    const apps = this.loadApps();
    const progress = (await this.ctx.storage.get<Progress>("progress")) ?? { index: 0, lines: [], newReviews: 0 };

    for (const app of apps.slice(progress.index, progress.index + BATCH_SIZE)) {
      await this.checkApp(app, progress);
      progress.index++;
    }

    if (progress.index < apps.length) {
      await this.ctx.storage.put("progress", progress);
      await this.ctx.storage.setAlarm(Date.now() + BATCH_DELAY_MS);
      return;
    }

    await this.ctx.storage.delete("progress");
    const next = new Date(Date.now() + INTERVAL_MS).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" });
    await this.sendTelegram([
      `📊 گزارش کافه‌بازار\nتعداد اپ: ${apps.length} | نظر جدید: ${progress.newReviews}`,
      ...progress.lines,
      `⏰ اجرای بعدی: ${next}`,
    ]);
  }

  private async resolveChatIds(): Promise<string[]> {
    const chatIds: string[] = [];
    for (const username of this.usernames) {
      const chatId = await this.ctx.storage.get<number>(`telegram:chat:${username}`);
      if (chatId != null) chatIds.push(String(chatId));
    }
    return chatIds;
  }

  private async sendTelegram(blocks: string[]): Promise<void> {
    const chatIds = await this.resolveChatIds();
    if (!chatIds.length) throw new Error("No Telegram chat registered; send /start to the bot from an allowed username first");
    await this.telegram.send(chatIds, blocks);
  }

  private loadApps(): App[] {
    return Array.from({ length: Number(this.env.APPS_COUNT) }, (_, i) => JSON.parse(this.env[`APPS_${i}`]) as App[]).flat();
  }

  private async checkApp(app: App, progress: Progress): Promise<void> {
    const errors: string[] = [];

    try {
      progress.newReviews += await this.checkReviews(app);
    } catch (error) {
      errors.push(String(error));
    }

    let line = `📱 ${app.name}`;
    try {
      line += await this.describeStats(app);
    } catch (error) {
      errors.push(String(error));
    }

    progress.lines.push(errors.length ? `${line}\n⚠️ ${errors.join(" | ")}` : line);
  }

  private async checkReviews(app: App): Promise<number> {
    const key = `seen:${app.package}`;
    const stored = await this.ctx.storage.get<number[]>(key);
    const seen = new Set(stored);
    const reviews = await this.bazaar.newReviews(app, seen, !stored);

    // The first run only records existing reviews
    if (stored && reviews.length) {
      await this.sendTelegram(
        [...reviews].reverse().map(
          (r) => `💬 نظر جدید برای ${app.name}\n${"⭐".repeat(r.rate)}\n${(r.text ?? "").slice(0, 1000)}\n${appUrl(app)}`,
        ),
      );
    }

    reviews.forEach((r) => seen.add(r.id));
    await this.ctx.storage.put(key, [...seen].slice(-5000));
    return stored ? reviews.length : 0;
  }

  private async describeStats(app: App): Promise<string> {
    const key = `stats:${app.package}`;
    const previous = await this.ctx.storage.get<Stats>(key);
    const current = await this.bazaar.stats(app);
    await this.ctx.storage.put(key, current);

    const added = previous?.ratingCount != null && current.ratingCount != null
      ? current.ratingCount - previous.ratingCount : 0;
    const changed = previous?.installs && previous.installs !== current.installs ? ` (قبلاً ${previous.installs})` : "";

    return `\nنصب از بازار: ${current.installs ?? "نامشخص"}${changed}` +
      `\nامتیاز: ${current.rating?.toFixed(1) ?? "-"} از ${current.ratingCount ?? "-"} رأی${added ? ` (${added > 0 ? "+" : ""}${added})` : ""}`;
  }
}

function normalizeUsername(username: string): string {
  return username.trim().replace(/^@/, "").toLowerCase();
}

function parseUsernames(raw: string): string[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("TELEGRAM_USERNAMES must be a JSON array");
  return parsed.map((u) => normalizeUsername(String(u))).filter(Boolean);
}
