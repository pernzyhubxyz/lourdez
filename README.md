# Lourdez — car insurance inventory

A simple private workspace for tracking car insurance clients, products, prices, totals, and payment status. Built with Next.js and Supabase, ready to deploy on Vercel.

## Run locally

1. Install Node.js 20.9 or later.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local` and add your Supabase project URL and anon key.
4. Run `supabase/schema.sql` in your Supabase project's SQL Editor.
5. Start the app with `npm run dev`.

The app offers email/password sign-up and sign-in. If Supabase email confirmation is enabled, new users need to confirm their address before signing in.

## Supabase setup

Find the project URL and anon key under **Project Settings → API** in Supabase. Put them in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

The SQL schema creates the `insurance_records` table and enables row-level security. Each signed-in user can access only their own records. Do not put a Supabase `service_role` key in this app or in a `NEXT_PUBLIC_` variable.

`total_amount` is calculated as quantity × unit price. `SRP / cost amount` is stored separately as entered. Amounts are displayed in Philippine pesos (PHP).

## Deploy to Vercel

Import this repository in Vercel, add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as project environment variables, and deploy. Run the SQL schema in Supabase before using the deployed app.
