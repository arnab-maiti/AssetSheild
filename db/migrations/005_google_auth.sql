-- Additive migration: Google Sign-In external identity support
-- Preserves all existing authorities and records. Non-destructive.

ALTER TABLE public.authorities
ADD COLUMN IF NOT EXISTS google_sub TEXT,
ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'local';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'authorities_auth_provider_check'
    ) THEN
        ALTER TABLE public.authorities
        ADD CONSTRAINT authorities_auth_provider_check
        CHECK (auth_provider IN ('local', 'google'));
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS authorities_google_sub_unique_idx
ON public.authorities (google_sub)
WHERE google_sub IS NOT NULL;
