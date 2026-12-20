import type { GscRow, GscSiteReport, GscTotals } from "./searchconsole";
import { escapeHtml } from "./traffic";

const MAX_QUERY_LENGTH = 70;
const MAX_PAGE_LENGTH = 90;

const DEVICE_LABELS: Record<string, string> = {
  MOBILE: "موبایل",
  DESKTOP: "دسکتاپ",
  TABLET: "تبلت",
};

export function buildGscBlocks(reports: GscSiteReport[]): string[] {
  return reports.flatMap((report) => buildSiteBlocks(report));
}

function buildSiteBlocks(report: GscSiteReport): string[] {
  const name = escapeHtml(report.name);
  return [
    buildDayBlock(report, name),
    buildMonthBlock(report, name),
    buildQueriesBlock(report, name),
    buildPagesBlock(report, name),
  ];
}

function buildDayBlock(report: GscSiteReport, name: string): string {
  const lines = [
    `🔍 سرچ کنسول <b>${name}</b> - آخرین روز داده (${report.latestDate})`,
    totalsLine(report.day.total),
    "📊 به تفکیک ساب‌دامین:",
  ];
  for (const row of report.day.hosts) lines.push(rowLine(row));
  if (!report.day.hosts.length) lines.push("- داده‌ای نیست");
  lines.push("ℹ️ دادهٔ گوگل ۲ تا ۳ روز تأخیر دارد");
  return lines.join("\n");
}

function buildMonthBlock(report: GscSiteReport, name: string): string {
  const lines = [
    `🔍 سرچ کنسول <b>${name}</b> - ۳۰ روز گذشته (${report.from30} تا ${report.to30})`,
    totalsLine(report.month.total),
    "📊 به تفکیک ساب‌دامین:",
  ];
  for (const row of report.month.hosts) lines.push(rowLine(row));
  if (!report.month.hosts.length) lines.push("- داده‌ای نیست");
  lines.push(shareLine("📱 دستگاه", report.month.devices, report.month.total, (key) => DEVICE_LABELS[key] ?? key));
  lines.push(shareLine("🌍 کشور", report.month.countries, report.month.total, (key) => key));
  return lines.join("\n");
}

function buildQueriesBlock(report: GscSiteReport, name: string): string {
  const lines = [`🔑 کلیدواژه‌های پرجستجو - <b>${name}</b>`, "🗓 ۳۰ روز گذشته:"];
  for (const row of report.monthQueries) lines.push(queryLine(row));
  if (!report.monthQueries.length) lines.push("- کلیدواژه‌ای نیست");
  lines.push(`📆 آخرین روز (${report.latestDate}):`);
  for (const row of report.dayQueries) lines.push(queryLine(row));
  if (!report.dayQueries.length) lines.push("- کلیدواژه‌ای نیست");
  lines.push("ℹ️ کوئری‌های کم‌تکرار توسط گوگل حذف می‌شوند");
  return lines.join("\n");
}

function buildPagesBlock(report: GscSiteReport, name: string): string {
  const lines = [`📄 برترین صفحات - <b>${name}</b> (۳۰ روز گذشته)`];
  const pages = report.month.topPages.filter((row) => row.clicks > 0 || row.impressions > 0);
  for (const row of pages) {
    lines.push(`${metricsText(row)} - ${escapeHtml(truncate(row.key, MAX_PAGE_LENGTH))}`);
  }
  if (!pages.length) lines.push("- داده‌ای نیست");
  return lines.join("\n");
}

function totalsLine(total: GscTotals): string {
  return `مجموع: ${metricsText(total)}`;
}

function rowLine(row: GscRow): string {
  return `• <b>${escapeHtml(row.key)}</b> - ${metricsText(row)}`;
}

function queryLine(row: GscRow): string {
  return `• ${escapeHtml(truncate(row.key, MAX_QUERY_LENGTH))} - ${metricsText(row)}`;
}

function metricsText(row: GscTotals): string {
  const ctr = row.impressions > 0 ? `${(row.ctr * 100).toFixed(1)}%` : "-";
  const position = row.impressions > 0 ? row.position.toFixed(1) : "-";
  return `🖱 ${formatInt(row.clicks)} | 🔎 ${formatInt(row.impressions)} | 📊 ${ctr} | 🎯 ${position}`;
}

function shareLine(label: string, rows: GscRow[], total: GscTotals, rename: (key: string) => string): string {
  if (!rows.length) return `${label}: -`;
  const base = total.clicks > 0 ? total.clicks : total.impressions;
  const parts = rows.map((row) => {
    const value = total.clicks > 0 ? row.clicks : row.impressions;
    const share = base > 0 ? `${((value / base) * 100).toFixed(1)}%` : "-";
    return `${rename(row.key)} ${share}`;
  });
  return `${label}: ${parts.join(" | ")}`;
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function formatInt(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}
