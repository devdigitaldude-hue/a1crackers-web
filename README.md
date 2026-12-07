# A1 Sivakasi Crackers

- `web/` – React + Vite landing page, plus the admin dashboard at `/admin` (React Router, Tailwind, lazy-loaded).
- `api/` – Express + Mongoose backend (MongoDB Atlas). Serves the built site in production.

## Run locally

```
npm run install:all
cp api/.env.example api/.env      # fill in MONGODB_URI, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, CLIENT_ORIGIN
npm run dev                       # API on :5000, site on http://localhost:5173 (proxies /api to the API)
```

Landing page: `http://localhost:5173` · Admin: `http://localhost:5173/admin`
(If 5173 is busy Vite picks the next port — that's fine, `/api` is proxied.)

Production: `npm run build && npm start` (see [DEPLOY.md](DEPLOY.md)).

## Admin account

The admin is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` the first time the API starts. After that the
database is the source of truth: editing `.env` does **not** change the password.

- Change it in the dashboard: **Account → Change password** (signs out all other sessions).
- Forgot it / reset from the command line:
  ```
  npm run admin:reset                          # sets ADMIN_EMAIL's password to ADMIN_PASSWORD from api/.env
  npm run admin:reset -- other@x.com NewPass1  # explicit email + password (creates the admin if missing)
  ```
- 5 wrong passwords lock the account for 15 minutes.

## Tests

```
npm test
```
vitest + supertest + mongodb-memory-server (an in-memory MongoDB; the first run downloads a mongod binary).
Covers lead validation, duplicate phones, rate limiting, admin auth, status updates and CSV export.

## Notes

- Same phone twice within 24h updates the existing lead (`submissionCount`) instead of creating a new one.
- Lead search is a case-insensitive partial match on name / phone / address.
- All dates in the dashboard and CSV are IST.
- `/admin` and `/api` are `noindex` (meta tag + `X-Robots-Tag`) and disallowed in `robots.txt`.
