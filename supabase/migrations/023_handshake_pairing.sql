-- Only the proof digest and expiry survive the browser's verification step.
CREATE TABLE IF NOT EXISTS public.handshake_pairings (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    proof text NOT NULL,
    expires_at timestamptz NOT NULL,
    attempts smallint NOT NULL DEFAULT 0
);
ALTER TABLE public.handshake_pairings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_pairing ON public.handshake_pairings;
CREATE POLICY own_pairing ON public.handshake_pairings FOR ALL
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.handshake_pairings TO authenticated;
ALTER TABLE public.handshake_connections ADD COLUMN IF NOT EXISTS display_name text;
