export interface Env {
  MONITOR: DurableObjectNamespace<import("./monitor").Monitor>;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_USERNAMES: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  ADMIN_KEY: string;
  APPS_COUNT: string;
  [key: `APPS_${number}`]: string;
}

export interface App { name: string; package: string; token: string }
export interface Review { id: number; text: string | null; rate: number }
export interface Stats { installs: string | null; rating: number | null; ratingCount: number | null }
export interface TelegramUpdate {
  message?: {
    chat?: { id?: number; type?: string };
    from?: { username?: string };
  };
}
