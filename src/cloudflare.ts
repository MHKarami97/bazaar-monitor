import type { Site } from "./types";

const GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";
const HOURS_24_MS = 24 * 60 * 60 * 1000;
const DAYS_30_MS = 30 * 24 * 60 * 60 * 1000;
const ROW_LIMIT = 500;

const TRAFFIC_QUERY = `query SiteTraffic($accountTag: string!, $siteTag: string!, $from: Time, $to: Time) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rumPageloadEventsAdaptiveGroups(
        limit: ${ROW_LIMIT}
        filter: { siteTag: $siteTag, datetime_geq: $from, datetime_leq: $to }
        orderBy: [count_DESC]
      ) {
        count
        sum { visits }
        dimensions { requestHost }
      }
    }
  }
}`;

interface TrafficRow {
  count: number;
  sum: { visits: number } | null;
  dimensions: { requestHost: string | null };
}

interface GraphqlResponse {
  data?: {
    viewer: { accounts: { rumPageloadEventsAdaptiveGroups: TrafficRow[] }[] };
  } | null;
  errors?: { message: string }[] | null;
}

export interface HostTraffic {
  host: string;
  pageviews: number;
  visits: number;
}

export interface SiteTraffic {
  name: string;
  last24h: HostTraffic[];
  last30d: HostTraffic[];
}

// Cloudflare Web Analytics (RUM) groups page loads by request host, so one
// subdomain never appears twice per period and already holds summed totals.
export class CloudflareAnalytics {
  constructor(private readonly apiToken: string) {}

  async siteTraffic(accountId: string, site: Site, now = new Date()): Promise<SiteTraffic> {
    const [last24h, last30d] = await Promise.all([
      this.queryHosts(accountId, site.siteTag, new Date(now.getTime() - HOURS_24_MS), now),
      this.queryHosts(accountId, site.siteTag, new Date(now.getTime() - DAYS_30_MS), now),
    ]);
    return { name: site.name, last24h, last30d };
  }

  private async queryHosts(accountId: string, siteTag: string, from: Date, to: Date): Promise<HostTraffic[]> {
    const response = await fetch(GRAPHQL_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        query: TRAFFIC_QUERY,
        variables: { accountTag: accountId, siteTag, from: from.toISOString(), to: to.toISOString() },
      }),
    });
    if (!response.ok) throw new Error(`Cloudflare GraphQL HTTP ${response.status}`);

    const body = await response.json<GraphqlResponse>();
    if (body.errors?.length) throw new Error(`Cloudflare GraphQL: ${body.errors.map((error) => error.message).join("; ")}`);

    const accounts = body.data?.viewer.accounts ?? [];
    return accounts
      .flatMap((account) => account.rumPageloadEventsAdaptiveGroups)
      .map((row) => ({
        host: row.dimensions.requestHost ?? "(unknown)",
        pageviews: row.count,
        visits: row.sum?.visits ?? 0,
      }));
  }
}
