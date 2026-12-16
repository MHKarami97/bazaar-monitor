import type { Env, TelegramUpdate } from "./types";
export { Monitor } from "./monitor";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (request.method === "POST" && pathname === "/telegram/webhook") return handleTelegramWebhook(request, env);

    if (!env.ADMIN_KEY || request.headers.get("Authorization") !== `Bearer ${env.ADMIN_KEY}`)
      return new Response("Unauthorized", { status: 401 });

    const monitor = env.MONITOR.get(env.MONITOR.idFromName("main"));

    if (request.method === "POST" && pathname === "/run") return new Response(await monitor.runNow());
    if (pathname === "/status") return new Response(await monitor.nextRun());
    if (pathname === "/telegram/status") return Response.json(await monitor.telegramStatus());
    return new Response("Not found", { status: 404 });
  },
};

async function handleTelegramWebhook(request: Request, env: Env): Promise<Response> {
  if (!env.TELEGRAM_WEBHOOK_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TELEGRAM_WEBHOOK_SECRET)
    return new Response("Unauthorized", { status: 401 });

  const update = (await request.json().catch(() => null)) as TelegramUpdate | null;
  const message = update?.message;
  const username = message?.from?.username;
  const chatId = message?.chat?.id;
  if (message?.chat?.type === "private" && username && typeof chatId === "number") {
    const monitor = env.MONITOR.get(env.MONITOR.idFromName("main"));
    await monitor.registerChat(username, chatId);
  }
  return new Response("OK");
}
