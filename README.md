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
- Never commit `apps.config.json`.
