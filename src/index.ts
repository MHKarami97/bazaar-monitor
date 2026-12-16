import type { Env } from "./types";
export { Monitor } from "./monitor";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!env.ADMIN_KEY || request.headers.get("Authorization") !== `Bearer ${env.ADMIN_KEY}`)
      return new Response("Unauthorized", { status: 401 });

    const { pathname } = new URL(request.url);
    const monitor = env.MONITOR.get(env.MONITOR.idFromName("main"));

    if (request.method === "POST" && pathname === "/run") return new Response(await monitor.runNow());
    if (pathname === "/status") return new Response(await monitor.nextRun());
    if (pathname === "/telegram/status") return Response.json(await monitor.telegramStatus());
    if (pathname === "/progress") return Response.json(await monitor.runStatus());
    return new Response("Not found", { status: 404 });
  },
};
