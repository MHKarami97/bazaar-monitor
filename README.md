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
- `cloudflare` adds Cloudflare Web Analytics traffic to the same report: `apiToken` needs Account Analytics Read, `accountId` is the account tag, and each entry of `sites` maps a `name` to its Web Analytics `siteTag` (the token in the JS snippet). Traffic is grouped by `requestHost` (subdomain) for the last 24 hours and last 30 days and is sent as its own Telegram message, separate from the app report. `visits` (shown as «شروع بازدید») is Cloudflare's Visits metric: page views whose referrer is another site or direct, so it is not a unique-visitor count and can be 0 for a subdomain whose page views all come from internal navigation; the API does not expose unique visitors here. The 30-day figure may be sampled by Cloudflare, so it is an estimate.
- `searchConsole` adds Google Search Console performance to the same report. Search Console does not accept service accounts, so it uses OAuth with your own Google account: enable "Google Search Console API" in Google Cloud, create an OAuth client ID of type "Desktop app", download its JSON as `oauthClientFile` (`gsc-oauth-client.json`, gitignored, never commit it), then run `npm run gsc-auth` once to sign in through the browser; it saves `gsc-token.json` (gitignored) with the refresh token. Set the OAuth consent screen publishing status to "In production", otherwise the refresh token expires after 7 days. `sites` maps a `name` to a property `siteUrl` exactly as Search Console lists it; use a Domain property (`sc-domain:example.com`) to cover the root domain and all subdomains in one place. Reports include the latest finalized day (Google data lags 2-3 days), the last 30 days, clicks/impressions/CTR/position per subdomain, top queries, top pages, devices and countries. Totals grouped with `page`/`query` dimensions may omit some anonymized rows.
- Telegram messages are sent to the chat IDs listed in `telegram.chatIds` (numeric chat IDs, not usernames).
- No webhook is configured, so the bot can be shared with other projects. If this bot previously had a webhook set for this Worker, remove it with `getUpdates`/`deleteWebhook` in the Telegram Bot API.
- Check Telegram config: `curl.exe -H "Authorization: Bearer ADMIN_KEY" https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/telegram/status`
- Check run progress and last run result: `curl.exe -H "Authorization: Bearer ADMIN_KEY" https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/progress` (`progress` while a run is in batches, `lastRun` after completion, including per-app lines and `reportSent`/`error`).
- Never commit `apps.config.json`.
