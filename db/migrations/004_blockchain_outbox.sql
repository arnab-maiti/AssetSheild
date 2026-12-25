
CREATE TABLE IF NOT EXISTS public.blockchain_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    asset_id UUID NOT NULL
        REFERENCES public.assets(id)
        ON DELETE RESTRICT,

    event_type TEXT NOT NULL
        CHECK (event_type IN ('ASSET_REVOCATION_REQUESTED')),

    dedupe_key TEXT NOT NULL UNIQUE,

    payload JSONB NOT NULL
        CHECK (jsonb_typeof(payload) = 'object'),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),

    attempts INTEGER NOT NULL DEFAULT 0
        CHECK (attempts >= 0),

    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    locked_at TIMESTAMPTZ,
    locked_by TEXT,

    last_error TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ
);

-- Efficiently find jobs ready for processing.
CREATE INDEX IF NOT EXISTS blockchain_outbox_pending_idx
ON public.blockchain_outbox (available_at, created_at)
WHERE status IN ('pending', 'failed');

-- Find processing jobs whose worker lease may have expired.
CREATE INDEX IF NOT EXISTS blockchain_outbox_processing_idx
ON public.blockchain_outbox (locked_at)
WHERE status = 'processing';

-- Retrieve an asset's outbox history.
CREATE INDEX IF NOT EXISTS blockchain_outbox_asset_idx
ON public.blockchain_outbox (asset_id, created_at DESC);

-- A permanent revocation request must not be enqueued twice for one asset.
CREATE UNIQUE INDEX IF NOT EXISTS blockchain_outbox_asset_revocation_unique_idx
ON public.blockchain_outbox (asset_id)
WHERE event_type = 'ASSET_REVOCATION_REQUESTED';
