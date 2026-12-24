import { DurableObject } from "cloudflare:workers";
import { BazaarClient, appUrl } from "./bazaar";
import { CloudflareAnalytics, type SiteTraffic } from "./cloudflare";
import { SearchConsoleClient, type GscSiteReport } from "./searchconsole";
import { buildGscBlocks } from "./searchconsole-report";
import { TelegramNotifier } from "./telegram";
import { buildTrafficBlocks, escapeHtml } from "./traffic";
import type { App, Env, GscSite, Site, Stats } from "./types";

const INTERVAL_MS = 12 * 60 * 60 * 1000;
const BATCH_DELAY_MS = 60 * 1000;
const BATCH_SIZE = 8; // keeps each run under the 50 subrequest limit of the free plan

interface AppReport {
  line: string;
  installs: number;
  ratingCount: number;
  rating: number;
  newReviews: number;
  installsChanged: boolean;
  hasErrors: boolean;
}
interface Progress { index: number; newReviews: number; items: AppReport[] }
type StoredAppReport = Partial<AppReport> & Pick<AppReport, "line" | "installs" | "ratingCount" | "rating">;
interface StatsReport { text: string; installs: number; ratingCount: number; rating: number; installsChanged: boolean }
type ReportMode = "changes" | "all";
interface LastRun {
  startedAt: string;
  finishedAt: string;
  totalApps: number;
  newReviews: number;
  lines: string[];
  reportSent: boolean;
  error?: string;
}

export class Monitor extends DurableObject<Env> {
  private readonly bazaar = new BazaarClient();
  private readonly telegram = new TelegramNotifier(this.env.TELEGRAM_BOT_TOKEN);
  private readonly chatIds = parseChatIds(this.env.TELEGRAM_CHAT_IDS);

  async runNow(): Promise<string> {
    if (!this.chatIds.length) return "No Telegram chat IDs configured. Set telegram.chatIds in apps.config.json and run npm run secrets.";
    await this.ctx.storage.setAlarm(Date.now() + 1000);
    return "Scheduled. Next runs repeat every 12 hours.";
  }

  async telegramStatus(): Promise<{ chatIds: string[] }> {
    return { chatIds: this.chatIds };
  }

  async nextRun(): Promise<string> {
    const time = await this.ctx.storage.getAlarm();
    return time ? new Date(time).toISOString() : "not scheduled";
  }

  async runStatus(): Promise<{
    nextAlarm: string | null;
    chatIds: string[];
    progress: Progress | null;
    lastRun: LastRun | null;
  }> {
    const [alarm, progress, lastRun] = await Promise.all([
      this.ctx.storage.getAlarm(),
      this.ctx.storage.get<Progress>("progress"),
      this.ctx.storage.get<LastRun>("lastRun"),
    ]);
    return {
      nextAlarm: alarm ? new Date(alarm).toISOString() : null,
      chatIds: this.chatIds,
      progress: progress ?? null,
      lastRun: lastRun ?? null,
    };
  }

  async alarm(): Promise<void> {
    // Scheduled first so a crash cannot break the chain
    await this.ctx.storage.setAlarm(Date.now() + INTERVAL_MS);
    const startedAt = new Date().toISOString();

    const reportMode = parseReportMode(this.env.REPORT_MODE);
    const apps = this.loadApps();
    const stored = await this.ctx.storage.get<{
      index: number;
      newReviews: number;
      lines?: string[];
      items?: StoredAppReport[];
    }>("progress");
    const progress: Progress = stored
      ? {
          index: stored.index,
          newReviews: stored.newReviews,
          items: (
            stored.items ?? (stored.lines ?? []).map((line): StoredAppReport => ({ line, installs: -1, ratingCount: -1, rating: -1 }))
          ).map((item) => ({
            line: item.line,
            installs: item.installs,
            ratingCount: item.ratingCount,
            rating: item.rating,
            newReviews: item.newReviews ?? 0,
            installsChanged: item.installsChanged ?? false,
            hasErrors: item.hasErrors ?? false,
          })),
        }
      : { index: 0, newReviews: 0, items: [] };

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
    const sorted = [...progress.items].sort(
      (a, b) => b.installs - a.installs || b.ratingCount - a.ratingCount || b.rating - a.rating,
    );
    const relevant = reportMode === "all"
      ? sorted
      : sorted.filter((item) => item.newReviews > 0 || item.installsChanged || item.hasErrors);
    const lines = relevant.map((item) => item.line);
    const trafficBlocks = await this.trafficReport();
    const searchConsoleBlocks = await this.searchConsoleReport();
    const report = [
      `📊 گزارش کافه‌بازار\nتعداد اپ: ${apps.length} | نظر جدید: ${progress.newReviews}`,
      ...lines,
      ...(lines.length ? [] : ["📭 تغییر جدیدی نبود"]),
      ...searchConsoleBlocks,
      `⏰ اجرای بعدی: ${next}`,
    ];
    const lastRun: LastRun = {
      startedAt,
      finishedAt: new Date().toISOString(),
      totalApps: apps.length,
      newReviews: progress.newReviews,
      lines,
      reportSent: false,
    };
    await this.ctx.storage.put("lastRun", lastRun);
    try {
      await this.sendTelegram(report);
      if (trafficBlocks.length) await this.sendTelegram(trafficBlocks);
    } catch (error) {
      await this.ctx.storage.put("lastRun", { ...lastRun, error: String(error) });
      throw error;
    }
    await this.ctx.storage.put("lastRun", { ...lastRun, reportSent: true });
  }

  private async trafficReport(): Promise<string[]> {
    if (!this.env.SITES) return [];
    try {
      const sites = parseSites(this.env.SITES);
      if (!sites.length) return [];

      const apiToken = this.env.CLOUDFLARE_API_TOKEN;
      const accountId = this.env.CLOUDFLARE_ACCOUNT_ID;
      if (!apiToken || !accountId) return ["⚠️ گزارش ترافیک: CLOUDFLARE_API_TOKEN یا CLOUDFLARE_ACCOUNT_ID تنظیم نشده"];

      const analytics = new CloudflareAnalytics(apiToken);
      const results = await Promise.allSettled(sites.map((site) => analytics.siteTraffic(accountId, site)));
      const reports: SiteTraffic[] = [];
      const errors: string[] = [];
      results.forEach((result, index) => {
        if (result.status === "fulfilled") reports.push(result.value);
        else errors.push(`⚠️ ترافیک ${escapeHtml(sites[index].name)}: ${escapeHtml(String(result.reason))}`);
      });
      const previousReports = (
        await Promise.all(reports.map((report) => this.ctx.storage.get<SiteTraffic>(`traffic:${report.name}`)))
      ).filter((report): report is SiteTraffic => report != null);
      await Promise.all(
        reports.map((report) => this.ctx.storage.put(`traffic:${report.name}`, report)),
      );
      return [...buildTrafficBlocks(reports, previousReports), ...errors];
    } catch (error) {
      return [`⚠️ گزارش ترافیک: ${escapeHtml(String(error))}`];
    }
  }

  private async searchConsoleReport(): Promise<string[]> {
    if (!this.env.GSC_SITES) return [];
    try {
      const sites = parseGscSites(this.env.GSC_SITES);
      if (!sites.length) return [];

      const clientId = this.env.GSC_OAUTH_CLIENT_ID;
      const clientSecret = this.env.GSC_OAUTH_CLIENT_SECRET;
      const refreshToken = this.env.GSC_REFRESH_TOKEN;
      if (!clientId || !clientSecret || !refreshToken) return [];

      const client = new SearchConsoleClient(clientId, clientSecret, refreshToken);
      const results = await Promise.allSettled(sites.map((site) => client.siteReport(site)));
      const reports: GscSiteReport[] = [];
      const errors: string[] = [];
      results.forEach((result, index) => {
        if (result.status === "fulfilled") reports.push(result.value);
        else errors.push(`⚠️ سرچ کنسول ${escapeHtml(sites[index].name)}: ${escapeHtml(String(result.reason))}`);
      });
      return [...buildGscBlocks(reports), ...errors];
    } catch (error) {
      return [`⚠️ گزارش سرچ کنسول: ${escapeHtml(String(error))}`];
    }
  }

  private async sendTelegram(blocks: string[]): Promise<void> {
    if (!this.chatIds.length) throw new Error("No Telegram chat IDs configured; set telegram.chatIds in apps.config.json and run npm run secrets");
    await this.telegram.send(this.chatIds, blocks);
  }

  private loadApps(): App[] {
    return Array.from({ length: Number(this.env.APPS_COUNT) }, (_, i) => JSON.parse(this.env[`APPS_${i}`]) as App[]).flat();
  }

  private async checkApp(app: App, progress: Progress): Promise<void> {
    const errors: string[] = [];
    let newReviews = 0;

    try {
      newReviews = await this.checkReviews(app);
      progress.newReviews += newReviews;
    } catch (error) {
      errors.push(String(error));
    }

    let line = `📱 <b>${escapeHtml(app.name)}</b>`;
    let stats: StatsReport | null = null;
    try {
      stats = await this.describeStats(app);
      line += stats.text;
    } catch (error) {
      errors.push(String(error));
    }

    if (errors.length) line += `\n⚠️ ${escapeHtml(errors.join(" | "))}`;
    progress.items.push({
      line,
      installs: stats?.installs ?? -1,
      ratingCount: stats?.ratingCount ?? -1,
      rating: stats?.rating ?? -1,
      newReviews,
      installsChanged: stats?.installsChanged ?? false,
      hasErrors: errors.length > 0,
    });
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
          (r) => `💬 نظر جدید برای <b>${escapeHtml(app.name)}</b>\n${"⭐".repeat(r.rate)}\n${escapeHtml((r.text ?? "").slice(0, 1000))}\n${appUrl(app)}`,
        ),
      );
    }

    reviews.forEach((r) => seen.add(r.id));
    await this.ctx.storage.put(key, [...seen].slice(-5000));
    return stored ? reviews.length : 0;
  }

  private async describeStats(app: App): Promise<StatsReport> {
    const key = `stats:${app.package}`;
    const previous = await this.ctx.storage.get<Stats>(key);
    const current = await this.bazaar.stats(app);
    await this.ctx.storage.put(key, current);

    const added = previous?.ratingCount != null && current.ratingCount != null
      ? current.ratingCount - previous.ratingCount : 0;
    const previousInstalls = parseInstalls(previous?.installs ?? null);
    const currentInstalls = parseInstalls(current.installs);
    const installsDelta = previous && previousInstalls >= 0 && currentInstalls >= 0
      ? currentInstalls - previousInstalls : null;
    const installsChanged = installsDelta != null
      ? installsDelta !== 0
      : Boolean(previous?.installs && previous.installs !== current.installs);
    const changed = formatInstallsChange(previous?.installs ?? null, current.installs, installsDelta);
    const installs = current.installs ?? "نامشخص";
    const rating = current.rating?.toFixed(1) ?? "-";
    const ratingCount = current.ratingCount ?? "-";

    return {
      text: `\n📥 نصب از بازار: <b>${escapeHtml(installs)}</b>${changed}` +
        `\n⭐ امتیاز: <b>${escapeHtml(rating)}</b> از <b>${escapeHtml(String(ratingCount))}</b> رأی${added ? ` (${added > 0 ? "+" : ""}${added})` : ""}`,
      installs: currentInstalls,
      ratingCount: current.ratingCount ?? -1,
      rating: current.rating ?? -1,
      installsChanged,
    };
  }
}

function parseInstalls(value: string | null | undefined): number {
  if (!value) return -1;
  const match = value.replace(/,/g, "").match(/([\d.]+)\s*(Thousand|Million|[KM])?/i);
  if (!match) return -1;
  const unit = (match[2] ?? "").toLowerCase();
  const multiplier = unit === "k" || unit === "thousand" ? 1e3 : unit === "m" || unit === "million" ? 1e6 : 1;
  return Number(match[1]) * multiplier;
}

function formatInstallsChange(previous: string | null, current: string | null, delta: number | null): string {
  if (!previous || previous === current) return "";
  if (delta != null && delta !== 0) {
    return delta > 0 ? ` (+${delta} بیشتر از قبل)` : ` (${delta} کمتر از قبل)`;
  }
  if (delta == null) return ` (قبلاً ${escapeHtml(previous)})`;
  return "";
}

function parseReportMode(raw: string | undefined): ReportMode {
  if (!raw || raw === "changes") return "changes";
  if (raw === "all") return "all";
  throw new Error(`Invalid REPORT_MODE "${raw}"; expected "changes" or "all"`);
}

function parseSites(raw: string): Site[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("SITES must be a JSON array");
  return parsed.map((value) => {
    const site = value as Partial<Site>;
    if (!site.name || !site.siteTag) throw new Error("Each site needs name and siteTag");
    return { name: site.name, siteTag: site.siteTag };
  });
}

function parseGscSites(raw: string): GscSite[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("GSC_SITES must be a JSON array");
  return parsed.map((value) => {
    const site = value as Partial<GscSite>;
    if (!site.name || !site.siteUrl) throw new Error("Each search console site needs name and siteUrl");
    return { name: site.name, siteUrl: site.siteUrl };
  });
}

function parseChatIds(raw: string): string[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("TELEGRAM_CHAT_IDS must be a JSON array");
  return parsed.map((id) => String(id).trim()).filter(Boolean);
}
