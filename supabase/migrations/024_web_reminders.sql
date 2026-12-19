-- Evaluated once per local day, including the repeated hour when daylight saving ends.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS notify_time time NOT NULL DEFAULT '09:00';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS reminders_checked_on date;

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
    session_digest text UNIQUE NOT NULL REFERENCES auth.sessions(digest) ON DELETE CASCADE,
    endpoint text UNIQUE NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    last_test timestamptz,
    UNIQUE(user_id, id)
);

-- A delivery groups one digest for a single destination. No financial payload goes to QStash.
CREATE TABLE IF NOT EXISTS public.notification_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
    subscription_id uuid,
    channel text NOT NULL CHECK (channel IN ('push','email')),
    CHECK ((channel = 'push') = (subscription_id IS NOT NULL)),
    FOREIGN KEY (user_id, subscription_id) REFERENCES public.push_subscriptions(user_id,id) ON DELETE CASCADE,
    items jsonb NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','queued','processing','sent','skipped','failed')),
    attempts integer NOT NULL DEFAULT 0,
    available_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS delivery_queue ON public.notification_deliveries(available_at)
    WHERE status IN ('pending','queued','processing');
CREATE INDEX IF NOT EXISTS delivery_history ON public.notification_deliveries(user_id,created_at);
ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_deliveries, public.push_subscriptions FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.notification_deliveries, public.push_subscriptions TO service_role;
