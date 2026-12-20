import type { HostTraffic, SiteTraffic } from "./cloudflare";

const LEGEND = "👤 بازدید (visits) | 👁 بازدید صفحه (pageviews)";

export function buildTrafficBlocks(reports: SiteTraffic[]): string[] {
  return reports.flatMap((report) => [
    buildBlock(report.name, "🕐 ۲۴ ساعت گذشته", report.last24h),
    buildBlock(report.name, "📅 ۳۰ روز گذشته", report.last30d) +
      "\nℹ️ عدد ۳۰ روزه ممکن است تخمینی باشد (نمونه‌برداری کلادفلر)",
  ]);
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildBlock(name: string, title: string, rows: HostTraffic[]): string {
  const sorted = [...rows].sort(
    (a, b) => b.visits - a.visits || b.pageviews - a.pageviews || a.host.localeCompare(b.host),
  );
  const totals = sorted.reduce(
    (sum, row) => ({ visits: sum.visits + row.visits, pageviews: sum.pageviews + row.pageviews }),
    { visits: 0, pageviews: 0 },
  );

  return [
    `📈 ترافیک <b>${escapeHtml(name)}</b> — ${title}`,
    LEGEND,
    `مجموع: 👤 ${format(totals.visits)} | 👁 ${format(totals.pageviews)}`,
    ...sorted.map((row) => `• ${escapeHtml(row.host)} — 👤 ${format(row.visits)} | 👁 ${format(row.pageviews)}`),
  ].join("\n");
}

function format(value: number): string {
  return value.toLocaleString("en-US");
}
