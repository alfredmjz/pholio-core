CREATE TABLE IF NOT EXISTS public.handshake_connections (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    owner_id uuid NOT NULL,
    ciphertext text NOT NULL,
    generation uuid NOT NULL DEFAULT gen_random_uuid(),
    synced_at timestamptz,
    failed boolean NOT NULL DEFAULT false
);
ALTER TABLE public.handshake_connections ADD COLUMN IF NOT EXISTS pending jsonb NOT NULL DEFAULT '[]';
ALTER TABLE public.handshake_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_connection ON public.handshake_connections;
CREATE POLICY own_connection ON public.handshake_connections FOR ALL
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.handshake_connections TO authenticated;

-- NULL means the user owns the category, including an explicit uncategorized choice.
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS handshake_auto boolean;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS handshake_category text;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS handshake_target uuid;
