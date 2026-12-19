-- A share keeps its identity when the bill date changes.
ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS handshake_owner uuid,
    ADD COLUMN IF NOT EXISTS handshake_group uuid,
    ADD COLUMN IF NOT EXISTS handshake_bill uuid;
CREATE UNIQUE INDEX IF NOT EXISTS handshake_share
    ON public.transactions(user_id, handshake_group, handshake_bill);

-- One connected identity per group, including months with no spending.
CREATE TABLE IF NOT EXISTS public.handshake_preferences (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    group_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    choices jsonb NOT NULL DEFAULT '{}',
    PRIMARY KEY (user_id, group_id)
);
ALTER TABLE public.handshake_preferences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_preferences ON public.handshake_preferences;
CREATE POLICY own_preferences ON public.handshake_preferences FOR ALL
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.handshake_preferences TO authenticated;

-- A generic ledger edit must never attach an account to a synced bill.
CREATE OR REPLACE FUNCTION public.guard_handshake_share() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.handshake_bill IS NOT NULL AND
        (NEW.linked_account_transaction_id IS NOT NULL OR NEW.source <> 'handshake'
         OR NEW.amount >= 0 OR NEW.recurring_expense_id IS NOT NULL
         OR NEW.handshake_owner IS NULL OR NEW.handshake_group IS NULL) THEN
        RAISE EXCEPTION 'Handshake shares are budget expenses only';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_handshake_share ON public.transactions;
CREATE TRIGGER guard_handshake_share BEFORE INSERT OR UPDATE ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.guard_handshake_share();
