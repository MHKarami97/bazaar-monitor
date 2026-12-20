import type { GscSite } from "./types";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_BASE = "https://www.googleapis.com/webmasters/v3/sites";
const ROW_LIMIT = 25_000;
const MAX_PAGES = 3;
const DATE_WINDOW_DAYS = 14;
const PERIOD_30_DAYS = 30;

interface ApiRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

interface QueryBody {
  startDate: string;
  endDate: string;
  dimensions?: string[];
  rowLimit?: number;
  startRow?: number;
  type?: string;
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

export interface GscTotals {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscRow extends GscTotals {
  key: string;
}

export interface GscSiteReport {
  name: string;
  latestDate: string;
  from30: string;
  to30: string;
  day: { total: GscTotals; hosts: GscRow[] };
  month: { total: GscTotals; hosts: GscRow[]; devices: GscRow[]; countries: GscRow[]; topPages: GscRow[] };
  dayQueries: GscRow[];
  monthQueries: GscRow[];
}

// Google Search Console performance data: OAuth 2.0 refresh-token auth,
// date ranges end at the latest day Google has finalized (2-3 days behind).
export class SearchConsoleClient {
  private token: string | null = null;
  private tokenExpiry = 0;

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly refreshToken: string,
  ) {}

  async siteReport(site: GscSite, now = new Date()): Promise<GscSiteReport> {
    const latestDate = await this.findLatestDate(site.siteUrl, now);
    const to30 = latestDate;
    const from30 = addDays(latestDate, -(PERIOD_30_DAYS - 1));

    const [dayTotal, monthTotal, dayPages, monthPages, dayQueriesRaw, monthQueriesRaw, devicesRaw, countriesRaw] =
      await Promise.all([
        this.query(site.siteUrl, { startDate: latestDate, endDate: latestDate }),
        this.query(site.siteUrl, { startDate: from30, endDate: to30 }),
        this.queryAll(site.siteUrl, { startDate: latestDate, endDate: latestDate, dimensions: ["page"] }),
        this.queryAll(site.siteUrl, { startDate: from30, endDate: to30, dimensions: ["page"] }),
        this.query(site.siteUrl, { startDate: latestDate, endDate: latestDate, dimensions: ["query"], rowLimit: 200 }),
        this.query(site.siteUrl, { startDate: from30, endDate: to30, dimensions: ["query"], rowLimit: 500 }),
        this.query(site.siteUrl, { startDate: from30, endDate: to30, dimensions: ["device"], rowLimit: 10 }),
        this.query(site.siteUrl, { startDate: from30, endDate: to30, dimensions: ["country"], rowLimit: 200 }),
      ]);

    return {
      name: site.name,
      latestDate,
      from30,
      to30,
      day: { total: toTotals(dayTotal[0]), hosts: aggregateHosts(dayPages) },
      month: {
        total: toTotals(monthTotal[0]),
        hosts: aggregateHosts(monthPages),
        devices: devicesRaw.map((row) => toRow(row.keys?.[0] ?? "UNKNOWN", row)),
        countries: sortByClicks(countriesRaw.map((row) => toRow(row.keys?.[0] ?? "(unknown)", row))).slice(0, 5),
        topPages: sortByClicks(monthPages.map((row) => toRow(row.keys?.[0] ?? "(unknown)", row))).slice(0, 10),
      },
      dayQueries: sortByImpressions(dayQueriesRaw.map((row) => toRow(row.keys?.[0] ?? "", row))).slice(0, 10),
      monthQueries: sortByImpressions(monthQueriesRaw.map((row) => toRow(row.keys?.[0] ?? "", row))).slice(0, 15),
    };
  }

  private async findLatestDate(siteUrl: string, now: Date): Promise<string> {
    const today = toDateString(now);
    const rows = await this.query(siteUrl, {
      startDate: addDays(today, -DATE_WINDOW_DAYS),
      endDate: addDays(today, -1),
      dimensions: ["date"],
      rowLimit: DATE_WINDOW_DAYS,
    });
    const dates = rows
      .map((row) => row.keys?.[0])
      .filter((value): value is string => Boolean(value))
      .sort();
    if (!dates.length) throw new Error(`no Search Console data in the last ${DATE_WINDOW_DAYS} days`);
    return dates[dates.length - 1];
  }

  private async queryAll(siteUrl: string, body: QueryBody): Promise<ApiRow[]> {
    const rows: ApiRow[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const startRow = page * ROW_LIMIT;
      const batch = await this.query(siteUrl, { ...body, rowLimit: ROW_LIMIT, startRow });
      rows.push(...batch);
      if (batch.length < ROW_LIMIT) break;
    }
    return rows;
  }

  private async query(siteUrl: string, body: QueryBody): Promise<ApiRow[]> {
    const token = await this.accessToken();
    const response = await fetch(`${API_BASE}/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "web", ...body }),
    });
    const raw = await response.text();
    if (!response.ok) throw new Error(`Search Console HTTP ${response.status}: ${apiErrorMessage(raw)}`);
    try {
      const parsed = JSON.parse(raw) as { rows?: ApiRow[] };
      return parsed.rows ?? [];
    } catch {
      throw new Error("Search Console returned invalid JSON");
    }
  }

  private async accessToken(): Promise<string> {
    if (this.token && Date.now() < this.tokenExpiry - 60_000) return this.token;

    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: this.refreshToken,
      }).toString(),
    });
    const raw = await response.text();
    let data: TokenResponse;
    try {
      data = JSON.parse(raw) as TokenResponse;
    } catch {
      throw new Error(`Google token HTTP ${response.status}: invalid JSON`);
    }
    if (!response.ok || !data.access_token) {
      const detail = data.error_description ?? data.error ?? raw;
      throw new Error(`Google token HTTP ${response.status}: ${detail}`);
    }
    this.token = data.access_token;
    this.tokenExpiry = Date.now() + (data.expires_in ?? 3600) * 1000;
    return this.token;
  }
}

function apiErrorMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed.error?.message) return parsed.error.message;
  } catch {
    // fall through to raw body
  }
  return raw.slice(0, 300);
}

function aggregateHosts(rows: ApiRow[]): GscRow[] {
  const byHost = new Map<string, { clicks: number; impressions: number; positionWeighted: number }>();
  for (const row of rows) {
    const page = row.keys?.[0] ?? "";
    const host = hostOf(page);
    const clicks = row.clicks ?? 0;
    const impressions = row.impressions ?? 0;
    const current = byHost.get(host) ?? { clicks: 0, impressions: 0, positionWeighted: 0 };
    current.clicks += clicks;
    current.impressions += impressions;
    current.positionWeighted += (row.position ?? 0) * impressions;
    byHost.set(host, current);
  }
  return [...byHost.entries()]
    .map(([host, value]) => ({
      key: host,
      clicks: value.clicks,
      impressions: value.impressions,
      ctr: value.impressions > 0 ? value.clicks / value.impressions : 0,
      position: value.impressions > 0 ? value.positionWeighted / value.impressions : 0,
    }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.key.localeCompare(b.key));
}

function hostOf(page: string): string {
  try {
    return new URL(page).hostname.toLowerCase();
  } catch {
    return "(unknown)";
  }
}

function toRow(key: string, row: ApiRow): GscRow {
  const clicks = row.clicks ?? 0;
  const impressions = row.impressions ?? 0;
  return {
    key,
    clicks,
    impressions,
    ctr: row.ctr ?? (impressions > 0 ? clicks / impressions : 0),
    position: row.position ?? 0,
  };
}

function toTotals(row: ApiRow | undefined): GscTotals {
  if (!row) return { clicks: 0, impressions: 0, ctr: 0, position: 0 };
  const { clicks, impressions, ctr, position } = toRow("", row);
  return { clicks, impressions, ctr, position };
}

function sortByClicks(rows: GscRow[]): GscRow[] {
  return [...rows].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.key.localeCompare(b.key));
}

function sortByImpressions(rows: GscRow[]): GscRow[] {
  return [...rows].sort(
    (a, b) => b.impressions - a.impressions || b.clicks - a.clicks || a.key.localeCompare(b.key),
  ).filter((row) => row.key && (row.clicks > 0 || row.impressions > 0));
}

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return toDateString(value);
}
