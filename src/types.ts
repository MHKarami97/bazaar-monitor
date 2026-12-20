export interface Env {
  MONITOR: DurableObjectNamespace<import("./monitor").Monitor>;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_CHAT_IDS: string;
  REPORT_MODE?: string;
  ADMIN_KEY: string;
  APPS_COUNT: string;
  [key: `APPS_${number}`]: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  SITES?: string;
  GSC_OAUTH_CLIENT_ID?: string;
  GSC_OAUTH_CLIENT_SECRET?: string;
  GSC_REFRESH_TOKEN?: string;
  GSC_SITES?: string;
}

export interface Site { name: string; siteTag: string }
export interface GscSite { name: string; siteUrl: string }

export interface App { name: string; package: string; token: string }
export interface Review { id: number; text: string | null; rate: number }
export interface Stats { installs: string | null; rating: number | null; ratingCount: number | null }
