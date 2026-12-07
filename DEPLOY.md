# Deploying A1 Sivakasi Crackers

**Chosen setup: single deploy.** One Node service runs the Express API *and* serves the built React site
(`web/dist`), including the SPA fallback so `/admin` refreshes work. Landing page, `/api` and `/admin`
share one origin, so the login cookie is first-party and CORS is a non-issue.

> The old static cPanel/`.htaccess` hosting can't run the API. Move the domain to a Node host (below),
> or keep the static site elsewhere and set `CLIENT_ORIGIN` to it **and** change the frontend to call an
> absolute API URL (not supported out of the box — the single deploy is recommended).

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `MONGODB_URI` | yes | Atlas connection string (`mongodb+srv://user:pass@cluster/...`) |
| `MONGODB_DB` | no | Database name, default `a1crackers` |
| `JWT_SECRET` | yes | ≥ 32 random chars: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | yes | Seeds the first admin on first start (password ≥ 8 chars). Changing these later does **not** change an existing admin — see README. |
| `CLIENT_ORIGIN` | yes | Public site URL, e.g. `https://a1sivakasi.com` (comma-separate several) |
| `NODE_ENV` | yes in prod | `production` (secure cookies, static serving, HSTS) |
| `PORT` | no | Hosts like Render/Railway inject it |
| `TRUST_PROXY` | no | Number of proxies in front; default `1` in production (needed for correct client IPs / rate limiting) |

The app refuses to start, with a clear message, if a required variable is missing.

## Build & start

```
npm run install:all     # installs api/ and web/ dependencies
npm run build           # builds web/dist
npm start               # NODE_ENV=production node api/src/index.js
```

## MongoDB Atlas

1. **Network Access → Add IP Address.** Add your server's outbound IP. Render/Railway have no fixed IP on
   free plans, so you may have to allow `0.0.0.0/0` — then rely on a strong DB password.
2. The DB user needs read/write on the `a1crackers` database.
3. Enable Atlas backups if your tier allows — this is your lead list.

## Render / Railway

- **Docker** (easiest): point the service at this repo; it uses the `Dockerfile`.
- **Without Docker**: Build `npm run install:all && npm run build`, Start `npm start`.
- Set the env vars above. Health check path: `/api/health`.
- Attach your domain; HTTPS is automatic.

## VPS (Ubuntu)

```
git clone … && cd A1-crackers && npm run install:all && npm run build
cp api/.env.example api/.env && nano api/.env      # NODE_ENV=production, PORT=5000, TRUST_PROXY=1
pm2 start "npm start" --name a1 && pm2 save
```
Put nginx (or Caddy) in front, proxy to `127.0.0.1:5000`, forward `X-Forwarded-For` / `X-Forwarded-Proto`,
and get a certificate with certbot.

## HTTPS & cookies

- In production the admin cookie is `HttpOnly; Secure; SameSite=Lax`, so `/admin` **only works over HTTPS**.
  (`http://localhost` also works for local testing.)
- Behind a proxy, `TRUST_PROXY` must be correct, otherwise every visitor shares the proxy's IP and the
  lead rate-limit (5 / 10 min / IP) will block real users.
- HSTS is sent by helmet; make sure HTTPS works before going live.

## Meta Pixel / Google Ads

The Content-Security-Policy only allows the site's own scripts. When you add pixels, allow their hosts in
`api/src/app.js` (`scriptSrc`, `connectSrc`, `imgSrc`) — e.g. `https://connect.facebook.net`,
`https://www.facebook.com`, `https://www.googletagmanager.com`, `https://www.google-analytics.com`.
Fire conversions from `web/src/tracking.js` (`lead_submit` runs only after the server saved the lead).
