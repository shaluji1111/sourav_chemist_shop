# MediStock Online

MediStock is a private, chemist-first inventory application. It keeps the latest supplier bill rate prominent while preserving every earlier purchase price, batch, expiry and stock movement.

## Features

- Shared shop PIN with encrypted, secure, `HttpOnly` sessions
- Database-backed login throttling after repeated failed attempts
- Fast medicine, company and batch-number search
- Latest printed bill rate, effective post-discount cost, per-unit cost and MRP
- Full supplier price history with audited price corrections
- Multi-line supplier purchase bills that atomically increase batch stock
- Manual sold, damaged, expired, returned and stock-count adjustments
- Low-stock, expiring, expired and missing-price filters
- One-time legacy MediStock CSV import with duplicate-import protection
- Inventory and complete price-history CSV exports
- Responsive desktop, tablet and phone interface

## Technology

- Next.js App Router and TypeScript
- Turso/libSQL through server-only route handlers
- Vercel deployment
- Zod validation, signed JOSE sessions and bcrypt PIN hashing
- Vitest unit tests

## Local setup

1. Install packages:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local`.

3. Generate a secure PIN hash:

   ```bash
   npm run pin:hash -- 1234
   ```

   In `.env` files, escape each dollar sign in the bcrypt hash as `\$`.

4. Generate a random session secret containing at least 32 characters.

5. Apply the database schema:

   ```bash
   npm run db:migrate
   ```

6. Start the app:

   ```bash
   npm run dev
   ```

## Required environment variables

| Variable | Purpose |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso/libSQL database URL |
| `TURSO_AUTH_TOKEN` | Server-side Turso database token |
| `SHOP_PIN_HASH` | Bcrypt hash of the shared shop PIN |
| `SESSION_SECRET` | Random key used to sign 12-hour shop sessions |

Never prefix database credentials with `NEXT_PUBLIC_`.

## Commands

```bash
npm test
npm run lint
npm run build
npm run db:migrate
npm run pin:hash -- 1234
```

## Legacy migration

Open the old local app and use **Export CSV**. In MediStock Online, unlock the shop and choose **Import old CSV**. The import preview validates the file before creating legacy opening-balance batches. The same exact file cannot add stock twice.

## Vercel deployment

1. Import this repository into Vercel.
2. Add all four required environment variables to Production, Preview and Development as appropriate.
3. Run `npm run db:migrate` against the production Turso database before the first deployment.
4. Deploy and check `/api/health`, then test login, search, purchase entry, adjustment and export.

The Turso token is used only in server-side code and is never shipped to the browser.
