# SMART DINE — Scan. Order. Track. Enjoy.

SMART DINE is a full-stack restaurant automation platform powering QR table ordering, real-time Kitchen Display Systems (KDS), floor staff operations, Razorpay online payments, and multi-tenant restaurant analytics.

## Architecture

- **Frontend**: React 19 + Vite + Tailwind CSS + React Router + Axios + Recharts + Socket.IO Client
- **Backend**: Node.js + Express + Socket.IO + JWT (`jsonwebtoken`) + `bcryptjs` + Firebase Admin Auth
- **Database**: Cloud SQL for PostgreSQL managed via Drizzle ORM (`src/db/schema.ts`, 16 normalized tables)
- **Payments**: Razorpay Orders API + HMAC-SHA256 server-side signature verification + Cash at Counter workflow

## Environment Configuration

See `.env.example` for optional credentials:
- `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET`: Enable live Razorpay Checkout (runs a server-signed sandbox verification gateway when unset).
- `JWT_SECRET` & `QR_SIGNING_SECRET`: Optional persistent HMAC/JWT signing keys.
- `ADMIN_BOOTSTRAP_PASSCODE`: Optional passcode required to claim the initial administrator account.

## Running Locally

```bash
npm install
npm run dev
```

The server listens on `http://localhost:3000`.
