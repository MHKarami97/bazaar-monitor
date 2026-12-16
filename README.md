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
- After deploying, set the bot webhook (replace placeholders):
  ```powershell
  $body = @{ url = "https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/telegram/webhook"; secret_token = "WEBHOOK_SECRET"; allowed_updates = @("message") } | ConvertTo-Json
  Invoke-RestMethod -Method Post -Uri "https://api.telegram.org/botBOT_TOKEN/setWebhook" -ContentType "application/json" -Body $body
  ```
- Each allowed user must send `/start` (or any message) to the bot once so the bot learns their `chat_id`.
- Check Telegram setup: `curl.exe -H "Authorization: Bearer ADMIN_KEY" https://bazaar-monitor.YOUR-SUBDOMAIN.workers.dev/telegram/status`
- Never commit `apps.config.json`.
