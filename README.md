# Lourdez — policy stock

A private workspace for tracking stock and outgoing policy records for Privacy, Motorcycle, Tricycle, and Truck policies, with a customer credit-debit ledger. Stock dates are recorded automatically; outgoing quantities reduce on-hand stock. Built with Next.js and Supabase, ready to deploy on Vercel.

## Run locally

1. Install Node.js 20.9 or later.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local` and add your Supabase project URL, anon key, and superadmin email.
4. Run `supabase/schema.sql` in your Supabase project's SQL Editor.
5. Start the app with `npm run dev`.

Create the superadmin user in Supabase Authentication with the email configured in `NEXT_PUBLIC_SUPERADMIN_EMAIL`. Sign in to the app with the username `admin` and that user's Supabase password. The sign-in checkbox can keep the secure session on this device or limit it to the current browser session; the app never stores the password. Registration is not available in the app.

## Supabase setup

Find the project URL and anon key under **Project Settings → API** in Supabase. Put them in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
NEXT_PUBLIC_SUPERADMIN_EMAIL=admin@your-domain.com
```

The SQL schema creates the `policy_stock_records`, `policy_outgoing_records`, `credit_debit_customers`, `credit_debit_transactions`, and `cashbook_transactions` tables and enables row-level security. Each signed-in user can access only their own records. Incoming stock batches store a unit/base price; outgoing records reference a selected batch and copy its unit price automatically. Outgoing dates default to the current date, total amounts are calculated as quantity × SRP / cost amount, and database checks prevent outgoing quantities from exceeding available stock. The outgoing view charts quantities sold over the last 14 days and totals by policy. The Profit record workspace calculates primary bill (quantity × unit/base price), total cost (quantity × SRP / cost amount), and profit (total cost − primary bill) for outgoing records. Profit records and totals can be filtered by month, and optional charts show profit by policy or grouped by week, month, quarter, or year. The Credit-debit workspace stores customer profiles and transactions with a “You gave” amount, a “You received” amount, or both in one transaction. The customer-balance popup shows combined all-time totals for all transactions and per-customer balances and received/given totals; selecting a customer expands their transaction history. Choose a customer profile and show its transaction records to filter the ledger and calculate that customer’s totals, or choose all transactions to view the full ledger; transactions can also be filtered by day, week, month, or year, or viewed across all time. Manual customer names are supported. Cashbook records cash-in or cash-out amounts with notes and date/time, and supports all-time, daily, weekly, monthly, and yearly filters. Both transaction workspaces support editing and deleting transaction records. Re-run `supabase/schema.sql` in the SQL Editor to add these tables or migrate existing credit-debit records. The old `insurance_records` table, if present, is left untouched. Do not put a Supabase `service_role` key in this app or in a `NEXT_PUBLIC_` variable.

The database only accepts the four policy types listed above and automatically sets each record's timestamp. The updated schema adds a base unit price to incoming stock batches and a stock-batch reference to outgoing records. Existing stock records are migrated with a ₱0 base price because their original prices are not available; existing outgoing records remain unassigned until edited.

## Deploy to Vercel

Import this repository in Vercel, add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SUPERADMIN_EMAIL` as project environment variables, and deploy. Run the SQL schema and create the superadmin Auth user in Supabase before using the deployed app.
