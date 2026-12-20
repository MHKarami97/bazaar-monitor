# Bazaar Monitor

```powershell
npm install
copy apps.config.example.json apps.config.json   # fill it in
npx wrangler login
npm run deploy
npm run secrets
curl.exe -X POST -H "Authorization: Bearer ADMIN_KEY" https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/run
curl.exe -H "Authorization: Bearer ADMIN_KEY" https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/status
```

- Run `/run` once. The alarm then repeats every 12 hours.
- After editing the app list or config, run `npm run secrets` again.
- `reportMode` controls the Telegram summary: `"changes"` (default) lists only apps with new reviews, install changes, or errors; `"all"` lists every app.
- `cloudflare` adds Cloudflare Web Analytics traffic to the same report: `apiToken` needs Account Analytics Read, `accountId` is the account tag, and each entry of `sites` maps a `name` to its Web Analytics `siteTag` (the token in the JS snippet). Traffic is grouped by `requestHost` (subdomain) for the last 24 hours and last 30 days. The 30-day figure may be sampled by Cloudflare, so it is an estimate.
- Telegram messages are sent to the chat IDs listed in `telegram.chatIds` (numeric chat IDs, not usernames).
- No webhook is configured, so the bot can be shared with other projects. If this bot previously had a webhook set for this Worker, remove it with `getUpdates`/`deleteWebhook` in the Telegram Bot API.
- Check Telegram config: `curl.exe -H "Authorization: Bearer ADMIN_KEY" https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/telegram/status`
- Check run progress and last run result: `curl.exe -H "Authorization: Bearer ADMIN_KEY" https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/progress` (`progress` while a run is in batches, `lastRun` after completion, including per-app lines and `reportSent`/`error`).
- Never commit `apps.config.json`.
