# AssetShield Deployment & Operations Guide

## Deployment Status Summary

| Component | Status | Notes |
| --- | --- | --- |
| Asset NFT contract (`contracts/Asset.sol`) | **Deployed to Sepolia** | `0x1c41ca43a8ba97940590994b00921b0ae787208f` (Chain ID `11155111`). Do not modify or redeploy. |
| RevocationRegistry (`contracts/RevocationRegistry.sol`) | **Implemented & tested locally; NOT yet deployed** | 30 Hardhat tests passing. Deploy only after explicit approval. |
| PostgreSQL schema & `blockchain_outbox` migration | **Implemented** | Migration file: `db/migrations/004_blockchain_outbox.sql`. Never run destructive SQL or `sequelize.sync({ alter: true })`. |
| Blockchain read/write provider architecture | **Implemented & tested locally** | Public verification requires no `PRIVATE_KEY`. |
| Transactional revocation service & admin route | **Implemented & tested locally** | `POST /api/assets/:id/revoke` (ADMIN only). |
| Blockchain outbox worker | **Implemented & tested locally; NOT started in production** | Run separately via `npm run worker:blockchain` after Registry deployment. |
| Fail-closed verification pipeline | **Implemented & tested locally** | Returns HTTP `503` until `REVOCATION_REGISTRY_ADDRESS` is deployed & configured. |
| CI workflow (`.github/workflows/ci.yml`) | **Implemented** | Runs syntax checks, compile, Hardhat, unit, and mocked integration tests without secrets. |

---

## 1. Prerequisites

- Node.js 22+ (ESM) and npm
- PostgreSQL 18+ (separate `AssetShield` and `AssetShield_test` databases)
- Pinata account (only for live asset upload)
- Ethereum Sepolia RPC endpoint (chain ID `11155111`)
- Funded Sepolia wallet (required **only** for contract deployment, minting, and the outbox worker — **not** required for public verification)

## 2. PostgreSQL Setup

1. Create application and test databases:
   ```sql
   CREATE DATABASE "AssetShield";
   CREATE DATABASE "AssetShield_test";
   ```
2. Back up any existing database before schema updates (`pg_dump`).
3. Ensure `TEST_DB_URL` strictly targets `AssetShield_test`. `src/config/testDatabase.js` refuses to connect otherwise.

## 3. Migration Execution

Apply versioned SQL migrations explicitly (never use `sequelize.sync({ alter: true })`):

```bash
npm run db:migrate
```

Ensure `db/migrations/004_blockchain_outbox.sql` is applied before running the revocation route or outbox worker.

## 4. Environment Variables

Copy `.env.example` to `.env` and populate values privately. Never commit `.env`.

| Variable | Required For | Notes |
| --- | --- | --- |
| `PORT` | API | Default `5000` |
| `DB_URL` | API / Worker / Migrations | PostgreSQL connection URI |
| `TEST_DB_URL` | `npm run test:db` | Must point to `AssetShield_test` |
| `JWT_SECRET` | API | Minimum 32 UTF-8 bytes; HS256 enforced |
| `JWT_EXPIRES_IN` | API | e.g., `1d` |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | `npm run seed:admin` | Password 12–72 chars; existing admin credentials are preserved on re-run |
| `PINATA_API_KEY`, `PINATA_SECRET_API_KEY` | Asset upload | Required only when uploading documents/metadata to IPFS |
| `SEPOLIA_RPC_URL` | Read & Write | Preferred RPC URL (falls back to `RPC_URL`) |
| `RPC_URL` | Legacy fallback | Optional if `SEPOLIA_RPC_URL` is set |
| `ASSET_CONTRACT_ADDRESS` | Read & Write | Existing Asset NFT: `0x1c41ca43a8ba97940590994b00921b0ae787208f` (falls back to `CONTRACT_ADDRESS`) |
| `REVOCATION_REGISTRY_ADDRESS` | Registry read/write, Worker, Live verification | Leave empty until deployed; do **not** use a fabricated address |
| `INITIAL_OWNER` | `npm run deploy:revocation` | Optional; defaults to deployer address |
| `PRIVATE_KEY` | Deploy / Mint / Worker **only** | **Not required** for public verification (`GET /api/verify/:tokenId`) |
| `OUTBOX_BATCH_SIZE`, `OUTBOX_POLL_INTERVAL_MS`, `OUTBOX_MAX_ATTEMPTS`, `OUTBOX_BACKOFF_BASE_MS`, `OUTBOX_BACKOFF_MAX_MS`, `OUTBOX_LEASE_TIMEOUT_MS`, `OUTBOX_CONFIRM_TIMEOUT_MS`, `OUTBOX_WORKER_ID` | Worker | Optional tuning; safe defaults built in |

## 5. Existing Asset Contract Configuration

- Network: Sepolia (Chain ID `11155111`)
- Address: `0x1c41ca43a8ba97940590994b00921b0ae787208f`
- Keep `ASSET_CONTRACT_ADDRESS` (or `CONTRACT_ADDRESS`) set to this address. Do not redeploy `Asset.sol`.

## 6. RevocationRegistry Deployment Prerequisites (NOT Yet Deployed)

Before running `npm run deploy:revocation`:
1. Confirm `npx hardhat compile` and `npm test` pass.
2. Confirm `SEPOLIA_RPC_URL` points to Sepolia (`11155111`).
3. Confirm the deployer `PRIVATE_KEY` wallet has Sepolia ETH.
4. Decide whether `INITIAL_OWNER` should be a separate multisig/admin address (recommended) or default to the deployer.
5. Obtain explicit approval before executing:
   ```bash
   npm run deploy:revocation
   ```
6. Save the returned address as `REVOCATION_REGISTRY_ADDRESS` in `.env`.
7. Verify read-only (requires no `PRIVATE_KEY`):
   ```bash
   npm run verify:revocation
   ```

## 7. Registry Owner & Authorized Revoker Setup

- On deployment, `initialOwner` is automatically authorized as a revoker.
- Ownership transfer auto-authorizes the new owner; old owner authorization stays explicit and can be removed via `removeRevoker`.
- Ownership renunciation is disabled.
- Authorize the outbox worker signer wallet using `addRevoker(workerSignerAddress)` from the owner account before starting the live worker.

## 8. Backend API Startup

```bash
npm start
```

Bootstrap the initial admin (idempotent — will not overwrite existing admin credentials):

```bash
npm run seed:admin
```

## 9. Separate Outbox Worker Startup

Start the worker **as a separate process** only after `RevocationRegistry` is deployed, verified, configured via `REVOCATION_REGISTRY_ADDRESS`, and the worker signer is authorized:

```bash
npm run worker:blockchain
```

The API server (`server.js`) never starts the worker automatically.

## 10. Health Checks

- API health: `GET /api/health` → expects HTTP `200` with `{ success: true, status: "healthy" }`.
- Security headers included: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` (`X-Powered-By` disabled).

## 11. Verification Behavior Before Registry Deployment

While `REVOCATION_REGISTRY_ADDRESS` is unset:
- Assets with non-active DB status (`revoked`, `expired`, `suspended`, `fraud_detected`, `pending_mint`, `mint_failed`) immediately return `verified: false` with appropriate HTTP status (`409`/`410`/`422`).
- Active assets with valid NFTs fail closed with HTTP `503` (`REGISTRY_NOT_CONFIGURED`) — verification **never** assumes an asset is unrevoked when the Registry is missing or unreachable.
- Document hash matching alone never makes an invalid or unverified asset valid.

## 12. Backup & Recovery Considerations

- Schedule automated `pg_dump` backups of `AssetShield` (including `assets`, `asset_events`, `authorities`, and `blockchain_outbox`).
- Never truncate `asset_events` or `blockchain_outbox`; they form the audit and reconciliation trail.
- For permanently failed outbox rows (`processed_at IS NOT NULL` and `last_error` starting with `[PERMANENT]`), fix the root cause first and only manually re-queue targeted rows after audit review. Never blindly re-queue `EVIDENCE_HASH_CONFLICT` rows.

## 13. Operational Security Warnings

- Never commit `.env`, private keys, RPC URLs with API keys, JWT secrets, or Pinata credentials.
- Use least-privilege RPC keys and separate deployer, owner, and worker wallets.
- Review any `asset_revocation_submitted` rows before retrying ambiguous timeouts to avoid redundant transactions.
- AssetShield uses PostgreSQL row locking, partial unique indexes, `FOR UPDATE SKIP LOCKED`, and on-chain reconciliation — it does not claim strict exactly-once blockchain broadcast across mid-crash windows.
- Authentication routes enforce in-memory rate limiting; place a reverse proxy rate limiter in front of multi-instance production deployments.

## 14. Phase 9 Integrated APIs & Google Sign-In Setup

### Newly Integrated Endpoints

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /api/assets` | `ADMIN` / `ISSUER` | Paginated asset list (`page`, `limit`, `status`, `search`). Issuers see only their own assets. |
| `GET /api/assets/:id` | `ADMIN` / owning `ISSUER` | Asset detail with audit events and safe outbox job summaries. |
| `GET /api/dashboard/stats` | `ADMIN` / `ISSUER` | Real PostgreSQL counts by status, recent events, and outbox summary (`ADMIN`). |
| `GET /api/events` | `ADMIN` / `ISSUER` | Paginated audit event log (`page`, `limit`, `eventType`, `assetId`). |
| `GET /api/auth/issuers` | `ADMIN` | Paginated issuer accounts (excludes `password_hash` and `google_sub`). |
| `POST /api/auth/google` | Public (rate-limited) | Verifies Google ID token server-side via `google-auth-library`. |

### Google Cloud OAuth Client Configuration

1. In Google Cloud Console → **APIs & Services → Credentials**, create an **OAuth 2.0 Client ID** of type **Web application**.
2. Add your frontend origins to **Authorized JavaScript origins** (e.g., `http://localhost:5173` for local dev and your HTTPS production origin).
3. Copy the **public Client ID** (no client secret is needed for the ID-token flow):
   - Backend `.env`: `GOOGLE_CLIENT_ID=<your-client-id>.apps.googleusercontent.com`
   - Frontend `frontend/.env`: `VITE_GOOGLE_CLIENT_ID=<your-client-id>.apps.googleusercontent.com`
4. Apply the additive migration (`db/migrations/005_google_auth.sql`) using `npm run db:migrate` after backing up your database. It adds nullable `google_sub` and `auth_provider` (`DEFAULT 'local'`) plus a unique partial index, preserving all existing rows.
5. Security policy:
   - Never silently links an existing password account by matching email (`409 ACCOUNT_LINK_REQUIRED`).
   - New Google accounts are created with `role: "ISSUER"` and `is_active: false` (`202 ACCOUNT_PENDING_APPROVAL`) and require explicit Admin approval.
   - If `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID` are unset, email/password auth and frontend builds continue working normally.

### Frontend Startup (Local)

```bash
npm start
npm --prefix frontend run dev
```

### Automated Test Suites

```bash
npm run test:unit
npm run test:integration
npm test
NODE_ENV=test npm run test:db
npm --prefix frontend run build
```
