import type { HostTraffic, SiteTraffic } from "./cloudflare";

export function buildTrafficBlocks(reports: SiteTraffic[]): string[] {
  return reports.flatMap((report) => [
    buildBlock(report.name, "🕐 ۲۴ ساعت گذشته", report.last24h),
    buildBlock(report.name, "📅 ۳۰ روز گذشته", report.last30d) +
      "\n\nℹ️ عدد ۳۰ روزه ممکن است تخمینی باشد (نمونه‌برداری کلادفلر)",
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

  const lines = [
    `📊 <b>ترافیک ${escapeHtml(name)}</b>`,
    title,
    "",
    `👤 شروع بازدید: <b>${format(totals.visits)}</b>  |  👁 بازدید صفحه: <b>${format(totals.pageviews)}</b>`,
    "────────────",
  ];
  if (!sorted.length) {
    lines.push("- ترافیکی ثبت نشده");
  } else {
    for (const row of sorted) {
      lines.push(
        `• <b>${escapeHtml(shortHost(row.host, name))}</b> - 👤 ${format(row.visits)} | 👁 ${format(row.pageviews)}`,
      );
    }
  }
  lines.push("", "ℹ️ «شروع بازدید» ورود از سایت دیگر یا مستقیم است (نه بازدیدکنندهٔ یکتا)");
  return lines.join("\n");
}

// The site name is already in the header, so show only the subdomain part.
function shortHost(host: string, siteName: string): string {
  const name = siteName.toLowerCase();
  const value = host.toLowerCase();
  if (value === name) return "دامنه اصلی";
  if (value.endsWith(`.${name}`)) return host.slice(0, -(name.length + 1));
  return host;
}

function format(value: number): string {
  return value.toLocaleString("en-US");
}
