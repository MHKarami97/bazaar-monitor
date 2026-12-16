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
- After editing the app list, run `npm run secrets` again.
- Telegram messages are sent only to the usernames listed in `telegram.usernames`.
- `telegram.webhookSecret` must be 1-256 characters using only letters, digits, `_` or `-` (for example a GUID without dashes).
- After deploying, set the bot webhook (replace placeholders):
  ```powershell
  curl.exe -X POST -H "Authorization: Bearer ADMIN_KEY" https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/telegram/setup
  ```
  Check it with `GET /telegram/webhook-info` (same `Authorization` header).
- Each allowed user must send `/start` (or any message) to the bot once so the bot learns their `chat_id`.
- Check Telegram setup: `curl.exe -H "Authorization: Bearer ADMIN_KEY" https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/telegram/status`
- Never commit `apps.config.json`.
