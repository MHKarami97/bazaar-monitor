import type { HostTraffic, SiteTraffic } from "./cloudflare";

export function buildTrafficBlocks(reports: SiteTraffic[], previousReports: SiteTraffic[] = []): string[] {
  const previousByName = new Map(previousReports.map((report) => [report.name, report]));
  return reports.flatMap((report) => {
    const previous = previousByName.get(report.name);
    return [
      buildBlock(report.name, "🕐 ۲۴ ساعت گذشته", report.last24h, previous?.last24h),
      buildBlock(report.name, "📅 ۳۰ روز گذشته", report.last30d, previous?.last30d),
    ];
  });
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildBlock(name: string, title: string, rows: HostTraffic[], previousRows?: HostTraffic[]): string {
  const sorted = [...rows].sort(
    (a, b) => b.visits - a.visits || b.pageviews - a.pageviews || a.host.localeCompare(b.host),
  );
  const totals = sumRows(sorted);
  const previousByHost = previousRows
    ? new Map(previousRows.map((row) => [row.host, row]))
    : null;
  const previousTotals = previousRows ? sumRows(previousRows) : null;

  const lines = [
    `📊 <b>ترافیک ${escapeHtml(name)}</b>`,
    title,
    "",
    `👤 شروع بازدید: <b>${format(totals.visits)}</b>${formatChange(totals.visits, previousTotals?.visits ?? null)}  |  👁 بازدید صفحه: <b>${format(totals.pageviews)}</b>${formatChange(totals.pageviews, previousTotals?.pageviews ?? null)}`,
    "────────────",
  ];
  if (!sorted.length) {
    lines.push("- ترافیکی ثبت نشده");
  } else {
    for (const row of sorted) {
      const previous = previousByHost?.get(row.host);
      lines.push(
        `• <b>${escapeHtml(shortHost(row.host, name))}</b> - 👤 ${format(row.visits)}${formatChange(row.visits, previousByHost ? (previous?.visits ?? 0) : null)} | 👁 ${format(row.pageviews)}${formatChange(row.pageviews, previousByHost ? (previous?.pageviews ?? 0) : null)}`,
      );
    }
  }
  return lines.join("\n");
}

function sumRows(rows: HostTraffic[]): { visits: number; pageviews: number } {
  return rows.reduce(
    (sum, row) => ({ visits: sum.visits + row.visits, pageviews: sum.pageviews + row.pageviews }),
    { visits: 0, pageviews: 0 },
  );
}

function formatChange(current: number, previous: number | null): string {
  if (previous == null) return "";
  const delta = current - previous;
  if (delta === 0) return "";
  return delta > 0 ? ` (+${format(delta)} بیشتر از قبل)` : ` (${format(delta)} کمتر از قبل)`;
}

// The site name is already in the header, so show only the subdomain part.
function shortHost(host: string, siteName: string): string {
  const name = siteName.toLowerCase();
  const value = host.toLowerCase();
  if (value === name) return "Main";
  if (value.endsWith(`.${name}`)) return host.slice(0, -(name.length + 1));
  return host;
}

function format(value: number): string {
  return value.toLocaleString("en-US");
}
