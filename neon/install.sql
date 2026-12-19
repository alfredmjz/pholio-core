\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['authenticated','anon','service_role','pholio_gateway','pholio_identity'] LOOP
   IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
     EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT',r);
   END IF;
 END LOOP;
END $$;
GRANT authenticated,service_role TO pholio_gateway;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$;
CREATE TABLE IF NOT EXISTS auth.users(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL,
 raw_user_meta_data jsonb NOT NULL DEFAULT '{}', created_at timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS unique_login ON auth.users(lower(email));
CREATE TABLE IF NOT EXISTS auth.links(
 digest text PRIMARY KEY, email text NOT NULL, change_for uuid REFERENCES auth.users ON DELETE CASCADE,
 expires timestamptz NOT NULL DEFAULT now()+interval '15 minutes'
);
CREATE TABLE IF NOT EXISTS auth.sessions(
 digest text PRIMARY KEY, user_id uuid REFERENCES auth.users ON DELETE CASCADE NOT NULL,
 expires timestamptz NOT NULL DEFAULT now()+interval '30 days'
);
CREATE TABLE IF NOT EXISTS auth.avatars(
 user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE, mime text NOT NULL, image bytea NOT NULL
);
GRANT USAGE ON SCHEMA auth TO authenticated,service_role,pholio_identity;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA auth TO pholio_identity;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['users','sessions','links','avatars'] LOOP
  EXECUTE format('ALTER TABLE auth.%I ENABLE ROW LEVEL SECURITY',t);
  IF NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='auth' AND tablename=t AND policyname='identity_backend') THEN
   EXECUTE format('CREATE POLICY identity_backend ON auth.%I FOR ALL TO pholio_identity USING (true) WITH CHECK (true)',t);
  END IF;
 END LOOP;
END $$;
\ir ../supabase/migrations/001_core.sql
\ir ../supabase/migrations/002_finance.sql
\ir ../supabase/migrations/003_budgeting.sql
\ir ../supabase/migrations/004_functions.sql
\ir ../supabase/migrations/005_promotions.sql
DROP FUNCTION IF EXISTS public.get_contribution_summaries(integer,integer);
\ir ../supabase/migrations/006_contributions.sql
\ir ../supabase/migrations/007_magic_link_sends.sql
\ir ../supabase/migrations/009_user_preferences.sql
\ir ../supabase/migrations/010_recurring_account_link.sql
\ir ../supabase/migrations/011_recurring_covered_due_date.sql
\ir ../supabase/migrations/012_overdraft_fees.sql
\ir ../supabase/migrations/013_card_statement_day.sql
\ir ../supabase/migrations/014_interest_posting.sql
\ir ../supabase/migrations/015_card_statement_balance.sql
\ir ../supabase/migrations/016_recurring_transfers.sql
\ir ../supabase/migrations/017_post_ledger_entries.sql
\ir ../supabase/migrations/018_contribution_override.sql
\ir ../supabase/migrations/019_debt_payment_legs.sql
\ir ../supabase/migrations/020_bill_pays_down_debt.sql
\ir ../supabase/migrations/021_handshake.sql
\ir ../supabase/migrations/022_handshake_sync.sql
\ir ../supabase/migrations/023_handshake_pairing.sql
\ir ../supabase/migrations/024_web_reminders.sql
DO $$
DECLARE t record;
BEGIN
 FOR t IN SELECT tablename,rowsecurity FROM pg_tables WHERE schemaname='public' LOOP
   IF NOT t.rowsecurity THEN RAISE EXCEPTION 'Missing RLS on %',t.tablename; END IF;
   EXECUTE format('DROP POLICY IF EXISTS pholio_jobs ON public.%I',t.tablename);
   EXECUTE format('CREATE POLICY pholio_jobs ON public.%I TO service_role USING (true) WITH CHECK (true)',t.tablename);
   IF t.tablename NOT IN ('magic_link_sends','notification_sends','notifications','push_subscriptions','notification_deliveries') THEN
     EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated',t.tablename);
   END IF;
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
