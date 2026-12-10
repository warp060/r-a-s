# SMART DINE — Scan. Order. Track. Enjoy.

SMART DINE is a full-stack restaurant automation platform powering QR table ordering, real-time Kitchen Display Systems (KDS), floor staff operations, GPay & PhonePe UPI QR scanner payments, and multi-tenant restaurant analytics.

## Architecture

- **Frontend**: React 19 + Vite + Tailwind CSS + React Router + Axios + Recharts + Socket.IO Client
- **Backend**: Node.js + Express + Socket.IO + JWT (`jsonwebtoken`) + `bcryptjs` + Firebase Admin Auth
- **Database**: Cloud SQL for PostgreSQL managed via Drizzle ORM (`src/db/schema.ts`, 16 normalized tables)
- **Payments**: Dynamic GPay / PhonePe UPI QR scanner (with optional custom merchant scanner image & UTR confirmation) + Cash at Counter workflow

## Environment Configuration

See `.env.example` for optional credentials:
- `JWT_SECRET` & `QR_SIGNING_SECRET`: Optional persistent HMAC/JWT signing keys.
- `ADMIN_BOOTSTRAP_PASSCODE`: Optional passcode required to claim the initial administrator account.

## Running Locally

```bash
npm install
npm run dev
```

The server listens on `http://localhost:3000`.

## Deploying Online (Render / Railway + Cloud Postgres)

1. Push to GitHub and create a Web Service (or use `render.yaml` Blueprint on Render / auto-detect on Railway).
2. Set **Build Command**: `npm install && npm run build` and **Start Command**: `npm start` (with `NODE_ENV=production`).
3. Connect a PostgreSQL database and set `DATABASE_URL` (plus `JWT_SECRET` and `QR_SIGNING_SECRET`). On first request, the server automatically creates any missing tables from `database/schema.sql` and seeds demo restaurant data.
4. *(Optional)* If you keep a separate Netlify frontend, set `VITE_API_URL=https://<your-render-or-railway-url>` in Netlify's environment variables and redeploy.
