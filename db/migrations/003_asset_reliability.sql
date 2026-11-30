BEGIN;

ALTER TABLE assets
ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
ADD COLUMN IF NOT EXISTS mint_attempts INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS mint_started_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS mint_confirmed_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS mint_error TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS
assets_idempotency_key_unique_idx
ON assets (idempotency_key)
WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS
assets_pending_mint_idx
ON assets (created_at)
WHERE status = 'pending_mint';

CREATE INDEX IF NOT EXISTS
assets_tx_hash_idx
ON assets (tx_hash)
WHERE tx_hash IS NOT NULL;

COMMIT;