# Lourdez — policy stock

A private workspace for tracking policy stock quantities for Privacy, Motorcycle, Tricycle, and Truck policies. Each stock record gets its date and time automatically. Built with Next.js and Supabase, ready to deploy on Vercel.

## Run locally

1. Install Node.js 20.9 or later.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local` and add your Supabase project URL, anon key, and superadmin email.
4. Run `supabase/schema.sql` in your Supabase project's SQL Editor.
5. Start the app with `npm run dev`.

Create the superadmin user in Supabase Authentication with the email configured in `NEXT_PUBLIC_SUPERADMIN_EMAIL`. Sign in to the app with the username `admin` and that user's Supabase password. Registration is not available in the app.

## Supabase setup

Find the project URL and anon key under **Project Settings → API** in Supabase. Put them in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
NEXT_PUBLIC_SUPERADMIN_EMAIL=admin@your-domain.com
```

The SQL schema creates the `policy_stock_records` table and enables row-level security. Each signed-in user can access only their own stock records. The old `insurance_records` table, if present, is left untouched; new policy-stock data is stored separately. Do not put a Supabase `service_role` key in this app or in a `NEXT_PUBLIC_` variable.

The database only accepts the four policy types listed above and automatically sets each record's timestamp.

## Deploy to Vercel

Import this repository in Vercel, add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SUPERADMIN_EMAIL` as project environment variables, and deploy. Run the SQL schema and create the superadmin Auth user in Supabase before using the deployed app.
