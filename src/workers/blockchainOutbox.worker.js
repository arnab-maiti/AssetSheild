import os from "node:os";
import { QueryTypes } from "sequelize";
import { ethers } from "ethers";

import sequelize from "../config/db.js";
import Asset from "../models/asset.model.js";
import AssetEvent from "../models/assetEvent.model.js";
import {
    EXPECTED_CHAIN_ID,
    getReadProvider,
    getSigner,
    getRegistryReadContract,
    getRegistryWriteContract,
    validateNetwork,
} from "../config/blockchain.js";
import {
    REVOCATION_OUTBOX_EVENT_TYPE,
    REVOCATION_AUDIT_EVENT_TYPE,
    normalizeEvidenceHash,
} from "../services/revocation.service.js";

export const REVOCATION_SUBMITTED_EVENT_TYPE = "asset_revocation_submitted";
export const REVOCATION_CONFIRMED_EVENT_TYPE = "asset_revocation_confirmed";
export const PERMANENT_ERROR_PREFIX = "[PERMANENT] ";

export const DEFAULT_WORKER_CONFIG = Object.freeze({
    batchSize: 10,
    pollIntervalMs: 5000,
    maxAttempts: 5,
    baseDelayMs: 5000,
    maxDelayMs: 300000,
    leaseTimeoutMs: 120000,
    confirmTimeoutMs: 60000,
});

const TOKEN_ID_REGEX = /^\d+$/;
const TX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
const MAX_ERROR_LENGTH = 1000;

export class WorkerError extends Error {
    constructor(code, message, { permanent = false, txHash = null } = {}) {
        super(message);
        this.name = "WorkerError";
        this.code = code;
        this.permanent = Boolean(permanent);
        if (txHash) {
            this.txHash = txHash;
        }
    }
}

export function sanitizeErrorMessage(message) {
    let text = String(message || "Unknown worker error");

    text = text.replace(/\b(?:https?|wss?):\/\/\S+/gi, "[REDACTED_URL]");

    const secrets = [
        process.env.SEPOLIA_RPC_URL?.trim(),
        process.env.RPC_URL?.trim(),
        process.env.PRIVATE_KEY?.trim(),
        process.env.PRIVATE_KEY?.trim()?.replace(/^0x/i, ""),
    ].filter(Boolean);

    for (const secret of secrets) {
        if (secret.length >= 8) {
            text = text.split(secret).join("[REDACTED]");
        }
    }

    if (text.length > MAX_ERROR_LENGTH) {
        text = text.slice(0, MAX_ERROR_LENGTH - 3) + "...";
    }

    return text;
}

export function calculateBackoffDelayMs(attempts, options = {}) {
    const baseDelayMs = options.baseDelayMs ?? DEFAULT_WORKER_CONFIG.baseDelayMs;
    const maxDelayMs = options.maxDelayMs ?? DEFAULT_WORKER_CONFIG.maxDelayMs;
    const randomFn = options.randomFn ?? Math.random;

    const exponent = Math.max(0, Number(attempts) - 1);
    const rawDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** exponent);
    const jitter = Math.floor(rawDelay * 0.25 * randomFn());
    return Math.min(maxDelayMs, Math.floor(rawDelay + jitter));
}

function parsePositiveIntEnv(name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
    const raw = process.env[name]?.trim();
    if (!raw) {
        return fallback;
    }

    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
        throw new WorkerError(
            "INVALID_WORKER_CONFIG",
            `${name} must be an integer between ${min} and ${max}`,
            { permanent: true }
        );
    }

    return parsed;
}

export function loadWorkerConfig(overrides = {}) {
    return {
        batchSize:
            overrides.batchSize ??
            parsePositiveIntEnv("OUTBOX_BATCH_SIZE", DEFAULT_WORKER_CONFIG.batchSize, {
                min: 1,
                max: 100,
            }),
        pollIntervalMs:
            overrides.pollIntervalMs ??
            parsePositiveIntEnv("OUTBOX_POLL_INTERVAL_MS", DEFAULT_WORKER_CONFIG.pollIntervalMs, {
                min: 250,
            }),
        maxAttempts:
            overrides.maxAttempts ??
            parsePositiveIntEnv("OUTBOX_MAX_ATTEMPTS", DEFAULT_WORKER_CONFIG.maxAttempts, {
                min: 1,
                max: 100,
            }),
        baseDelayMs:
            overrides.baseDelayMs ??
            parsePositiveIntEnv("OUTBOX_BACKOFF_BASE_MS", DEFAULT_WORKER_CONFIG.baseDelayMs, {
                min: 100,
            }),
        maxDelayMs:
            overrides.maxDelayMs ??
            parsePositiveIntEnv("OUTBOX_BACKOFF_MAX_MS", DEFAULT_WORKER_CONFIG.maxDelayMs, {
                min: 1000,
            }),
        leaseTimeoutMs:
            overrides.leaseTimeoutMs ??
            parsePositiveIntEnv("OUTBOX_LEASE_TIMEOUT_MS", DEFAULT_WORKER_CONFIG.leaseTimeoutMs, {
                min: 1000,
            }),
        confirmTimeoutMs:
            overrides.confirmTimeoutMs ??
            parsePositiveIntEnv("OUTBOX_CONFIRM_TIMEOUT_MS", DEFAULT_WORKER_CONFIG.confirmTimeoutMs, {
                min: 1000,
            }),
        workerId:
            overrides.workerId ??
            (process.env.OUTBOX_WORKER_ID?.trim() || `${os.hostname()}-${process.pid}`),
    };
}

function defaultLogger(level, event, fields = {}) {
    const entry = {
        ts: new Date().toISOString(),
        level,
        component: "blockchain-outbox-worker",
        event,
        ...fields,
    };

    const line = JSON.stringify(entry);
    if (level === "error") {
        console.error(line);
    } else if (level === "warn") {
        console.warn(line);
    } else {
        console.log(line);
    }
}

export function validateOutboxEventPayload(event) {
    if (!event || event.event_type !== REVOCATION_OUTBOX_EVENT_TYPE) {
        throw new WorkerError(
            "INVALID_EVENT_TYPE",
            `Unsupported outbox event type: ${event?.event_type ?? "missing"}`,
            { permanent: true }
        );
    }

    const payload = event.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new WorkerError(
            "INVALID_PAYLOAD",
            "Outbox payload must be a non-null JSON object",
            { permanent: true }
        );
    }

    const rawContract =
        typeof payload.assetContract === "string"
            ? payload.assetContract.trim()
            : "";
    if (!rawContract || !ethers.isAddress(rawContract) || rawContract === ethers.ZeroAddress) {
        throw new WorkerError(
            "INVALID_PAYLOAD",
            "Outbox payload assetContract must be a valid non-zero Ethereum address",
            { permanent: true }
        );
    }
    const assetContract = ethers.getAddress(rawContract);

    const rawTokenId = payload.tokenId;
    const tokenIdStr =
        rawTokenId === null || rawTokenId === undefined
            ? ""
            : String(rawTokenId).trim();
    if (!TOKEN_ID_REGEX.test(tokenIdStr) || BigInt(tokenIdStr) <= 0n) {
        throw new WorkerError(
            "INVALID_PAYLOAD",
            "Outbox payload tokenId must be a positive integer string",
            { permanent: true }
        );
    }

    let evidenceHash;
    try {
        evidenceHash = normalizeEvidenceHash(payload.evidenceHash);
    } catch (error) {
        throw new WorkerError(
            "INVALID_PAYLOAD",
            `Invalid outbox payload evidenceHash: ${error.message}`,
            { permanent: true }
        );
    }

    const rawChainId = payload.chainId;
    let chainId;
    try {
        chainId = BigInt(rawChainId);
    } catch {
        throw new WorkerError(
            "WRONG_CHAIN_ID",
            "Outbox payload chainId must be a valid numeric chain ID",
            { permanent: true }
        );
    }

    if (chainId !== EXPECTED_CHAIN_ID) {
        throw new WorkerError(
            "WRONG_CHAIN_ID",
            `Outbox payload chainId must be Sepolia (${EXPECTED_CHAIN_ID}), got ${chainId}`,
            { permanent: true }
        );
    }

    return {
        assetContract,
        tokenId: BigInt(tokenIdStr),
        tokenIdString: tokenIdStr,
        evidenceHash,
        chainId: chainId.toString(),
    };
}

function classifyBlockchainError(error) {
    if (error instanceof WorkerError) {
        return error;
    }

    const permanentCodes = new Set([
        "MISSING_REGISTRY_ADDRESS",
        "INVALID_CONTRACT_ADDRESS",
        "MISSING_PRIVATE_KEY",
        "INVALID_PRIVATE_KEY",
        "WRONG_CHAIN_ID",
        "CONTRACT_INIT_ERROR",
    ]);

    if (error?.code && permanentCodes.has(error.code)) {
        return new WorkerError(
            error.code,
            sanitizeErrorMessage(error.message),
            { permanent: true }
        );
    }

    return new WorkerError(
        error?.code || "RPC_CONNECTION_ERROR",
        sanitizeErrorMessage(error?.shortMessage || error?.message),
        { permanent: false, txHash: error?.txHash || error?.transactionHash || null }
    );
}

function extractTxHash(receiptOrTx) {
    const hash = receiptOrTx?.hash ?? receiptOrTx?.transactionHash;
    return typeof hash === "string" && TX_HASH_REGEX.test(hash) ? hash : null;
}

async function resolveActorId(event, deps) {
    const EventModel = deps.AssetEvent ?? AssetEvent;
    const AssetModel = deps.Asset ?? Asset;

    if (typeof EventModel?.findOne === "function") {
        const requestEvent = await EventModel.findOne({
            where: {
                asset_id: event.asset_id,
                event_type: REVOCATION_AUDIT_EVENT_TYPE,
            },
            order: [["created_at", "DESC"]],
        });
        if (requestEvent?.performed_by) {
            return requestEvent.performed_by;
        }
    }

    if (typeof AssetModel?.findByPk === "function") {
        const asset = await AssetModel.findByPk(event.asset_id);
        if (asset?.issued_by) {
            return asset.issued_by;
        }
    }

    return null;
}

async function findSubmittedTxHash(event, deps) {
    const EventModel = deps.AssetEvent ?? AssetEvent;
    if (typeof EventModel?.findOne !== "function") {
        return null;
    }

    const submitted = await EventModel.findOne({
        where: {
            asset_id: event.asset_id,
            event_type: REVOCATION_SUBMITTED_EVENT_TYPE,
        },
        order: [["created_at", "DESC"]],
    });

    const hash = submitted?.metadata?.tx_hash ?? submitted?.metadata?.transaction_hash;
    if (
        typeof hash === "string" &&
        TX_HASH_REGEX.test(hash) &&
        (!submitted?.metadata?.outbox_id || submitted.metadata.outbox_id === event.id)
    ) {
        return hash;
    }

    return null;
}

async function recordAuditEvent(event, eventType, metadata, deps, logger) {
    const EventModel = deps.AssetEvent ?? AssetEvent;
    if (typeof EventModel?.create !== "function") {
        return;
    }

    try {
        const performedBy = await resolveActorId(event, deps);
        if (!performedBy) {
            logger("warn", "audit_event_skipped_missing_actor", {
                outboxId: event.id,
                assetId: event.asset_id,
                eventType,
            });
            return;
        }

        await EventModel.create({
            asset_id: event.asset_id,
            event_type: eventType,
            performed_by: performedBy,
            metadata,
        });
    } catch (error) {
        logger("warn", "audit_event_write_failed", {
            outboxId: event.id,
            assetId: event.asset_id,
            eventType,
            error: sanitizeErrorMessage(error?.message),
        });
    }
}

export async function claimOutboxEvents(config, deps = {}) {
    const db = deps.sequelize ?? sequelize;
    const now = deps.now ? deps.now() : new Date();
    const staleBefore = new Date(now.getTime() - config.leaseTimeoutMs);

    return db.transaction(async (transaction) => {
        // Retire stale processing leases that already reached max attempts.
        await db.query(
            `UPDATE public.blockchain_outbox
             SET status = 'failed',
                 locked_at = NULL,
                 locked_by = NULL,
                 processed_at = :now,
                 updated_at = :now,
                 last_error = :maxAttemptsError
             WHERE event_type = :eventType
               AND status = 'processing'
               AND locked_at IS NOT NULL
               AND locked_at <= :staleBefore
               AND attempts >= :maxAttempts`,
            {
                type: QueryTypes.UPDATE,
                transaction,
                replacements: {
                    eventType: REVOCATION_OUTBOX_EVENT_TYPE,
                    now,
                    staleBefore,
                    maxAttempts: config.maxAttempts,
                    maxAttemptsError: `${PERMANENT_ERROR_PREFIX}MAX_ATTEMPTS_EXCEEDED: Processing lease expired after maximum attempts`,
                },
            }
        );

        const claimed = await db.query(
            `WITH candidates AS (
                SELECT id
                FROM public.blockchain_outbox
                WHERE event_type = :eventType
                  AND attempts < :maxAttempts
                  AND (
                      (status = 'pending' AND available_at <= :now)
                      OR (status = 'failed' AND processed_at IS NULL AND available_at <= :now)
                      OR (status = 'processing' AND locked_at IS NOT NULL AND locked_at <= :staleBefore)
                  )
                ORDER BY available_at ASC, created_at ASC
                LIMIT :batchSize
                FOR UPDATE SKIP LOCKED
            )
            UPDATE public.blockchain_outbox AS o
            SET status = 'processing',
                attempts = o.attempts + 1,
                locked_at = :now,
                locked_by = :workerId,
                updated_at = :now
            FROM candidates
            WHERE o.id = candidates.id
            RETURNING o.*`,
            {
                type: QueryTypes.SELECT,
                transaction,
                replacements: {
                    eventType: REVOCATION_OUTBOX_EVENT_TYPE,
                    batchSize: config.batchSize,
                    maxAttempts: config.maxAttempts,
                    workerId: config.workerId,
                    now,
                    staleBefore,
                },
            }
        );

        return Array.isArray(claimed) ? claimed : [];
    });
}

async function markCompleted(event, config, deps) {
    const db = deps.sequelize ?? sequelize;
    const now = deps.now ? deps.now() : new Date();

    await db.query(
        `UPDATE public.blockchain_outbox
         SET status = 'completed',
             processed_at = :now,
             locked_at = NULL,
             locked_by = NULL,
             last_error = NULL,
             updated_at = :now
         WHERE id = :id AND locked_by = :workerId`,
        {
            type: QueryTypes.UPDATE,
            replacements: {
                id: event.id,
                workerId: config.workerId,
                now,
            },
        }
    );
}

async function markFailed(event, error, config, deps) {
    const db = deps.sequelize ?? sequelize;
    const now = deps.now ? deps.now() : new Date();
    const attempts = Number(event.attempts ?? 1);
    const exhausted = attempts >= config.maxAttempts;
    const isPermanent = Boolean(error.permanent || exhausted);

    const sanitized = sanitizeErrorMessage(error.message);
    const storedError = isPermanent
        ? `${PERMANENT_ERROR_PREFIX}${error.code}: ${sanitized}`
        : `${error.code}: ${sanitized}`;

    const nextAvailableAt = isPermanent
        ? now
        : new Date(
              now.getTime() +
                  calculateBackoffDelayMs(attempts, {
                      baseDelayMs: config.baseDelayMs,
                      maxDelayMs: config.maxDelayMs,
                      randomFn: deps.randomFn,
                  })
          );

    await db.query(
        `UPDATE public.blockchain_outbox
         SET status = 'failed',
             available_at = :availableAt,
             processed_at = :processedAt,
             locked_at = NULL,
             locked_by = NULL,
             last_error = :lastError,
             updated_at = :now
         WHERE id = :id AND locked_by = :workerId`,
        {
            type: QueryTypes.UPDATE,
            replacements: {
                id: event.id,
                workerId: config.workerId,
                availableAt: nextAvailableAt,
                processedAt: isPermanent ? now : null,
                lastError: storedError.slice(0, MAX_ERROR_LENGTH),
                now,
            },
        }
    );

    return {
        permanent: isPermanent,
        exhausted,
        nextAvailableAt: isPermanent ? null : nextAvailableAt,
    };
}

async function verifyOnChainRevocationState(registryRead, assetContract, tokenId, expectedHash) {
    const revoked = await registryRead.isRevoked(assetContract, tokenId);
    if (!revoked) {
        return { state: "not_revoked" };
    }

    const record = await registryRead.revocations(assetContract, tokenId);
    const onChainHash = String(record?.evidenceHash ?? record?.[3] ?? "").toLowerCase();

    if (onChainHash === expectedHash.toLowerCase()) {
        return { state: "matched", onChainHash };
    }

    return { state: "conflict", onChainHash };
}

export async function processOutboxEvent(event, config, deps = {}) {
    const logger = deps.logger ?? defaultLogger;
    const providerFn = deps.getReadProvider ?? getReadProvider;
    const signerFn = deps.getSigner ?? getSigner;
    const registryReadFn = deps.getRegistryReadContract ?? getRegistryReadContract;
    const registryWriteFn = deps.getRegistryWriteContract ?? getRegistryWriteContract;
    const validateNetFn = deps.validateNetwork ?? validateNetwork;

    let validated;
    try {
        // 1. Validate event type and payload before touching blockchain.
        validated = validateOutboxEventPayload(event);

        // 2. Resolve read provider, registry contracts, and signer.
        const provider = providerFn();
        await validateNetFn(provider);

        const registryRead = registryReadFn();
        const registryAddress = String(registryRead.target ?? registryRead.address ?? "");
        const deployedCode = await provider.getCode(registryAddress);

        if (!deployedCode || deployedCode === "0x") {
            throw new WorkerError(
                "REGISTRY_NOT_DEPLOYED",
                "RevocationRegistry contract is not deployed at the configured address",
                { permanent: true }
            );
        }

        const signer = signerFn();
        const signerAddress = await signer.getAddress();
        const isAuthorized = await registryRead.authorizedRevokers(signerAddress);

        if (!isAuthorized) {
            throw new WorkerError(
                "UNAUTHORIZED_SIGNER",
                "Configured signer is not an authorized revoker on RevocationRegistry",
                { permanent: true }
            );
        }

        // 3. Check on-chain revocation state BEFORE attempting any transaction.
        const preCheck = await verifyOnChainRevocationState(
            registryRead,
            validated.assetContract,
            validated.tokenId,
            validated.evidenceHash
        );

        if (preCheck.state === "matched") {
            await markCompleted(event, config, deps);
            await recordAuditEvent(
                event,
                REVOCATION_CONFIRMED_EVENT_TYPE,
                {
                    outbox_id: event.id,
                    dedupe_key: event.dedupe_key,
                    asset_contract: validated.assetContract,
                    token_id: validated.tokenIdString,
                    evidence_hash: validated.evidenceHash,
                    chain_id: validated.chainId,
                    reconciled: true,
                },
                deps,
                logger
            );
            logger("info", "outbox_event_reconciled_existing", {
                outboxId: event.id,
                assetId: event.asset_id,
                tokenId: validated.tokenIdString,
            });
            return { outcome: "completed", reconciled: true };
        }

        if (preCheck.state === "conflict") {
            throw new WorkerError(
                "EVIDENCE_HASH_CONFLICT",
                "Asset is already revoked on-chain with a different evidence hash",
                { permanent: true }
            );
        }

        // 4. Recover a previously submitted transaction if one was recorded.
        const previousTxHash = await findSubmittedTxHash(event, deps);
        if (previousTxHash) {
            const existingReceipt = await provider.getTransactionReceipt(previousTxHash);

            if (!existingReceipt) {
                throw new WorkerError(
                    "TX_CONFIRMATION_PENDING",
                    `Previously submitted transaction ${previousTxHash} is still awaiting confirmation`,
                    { permanent: false, txHash: previousTxHash }
                );
            }

            if (existingReceipt.status !== 1) {
                throw new WorkerError(
                    "TX_REVERTED",
                    `Previously submitted transaction ${previousTxHash} reverted on-chain`,
                    { permanent: true, txHash: previousTxHash }
                );
            }

            const recoveredCheck = await verifyOnChainRevocationState(
                registryRead,
                validated.assetContract,
                validated.tokenId,
                validated.evidenceHash
            );

            if (recoveredCheck.state === "conflict") {
                throw new WorkerError(
                    "EVIDENCE_HASH_CONFLICT",
                    "Recovered transaction confirmed but on-chain evidence hash conflicts",
                    { permanent: true, txHash: previousTxHash }
                );
            }

            if (recoveredCheck.state !== "matched") {
                throw new WorkerError(
                    "ONCHAIN_STATE_MISMATCH",
                    "Recovered transaction receipt confirmed but revocation state is not yet visible",
                    { permanent: false, txHash: previousTxHash }
                );
            }

            await markCompleted(event, config, deps);
            await recordAuditEvent(
                event,
                REVOCATION_CONFIRMED_EVENT_TYPE,
                {
                    outbox_id: event.id,
                    dedupe_key: event.dedupe_key,
                    transaction_hash: previousTxHash,
                    block_number: existingReceipt.blockNumber,
                    asset_contract: validated.assetContract,
                    token_id: validated.tokenIdString,
                    evidence_hash: validated.evidenceHash,
                    chain_id: validated.chainId,
                    reconciled: true,
                },
                deps,
                logger
            );
            return {
                outcome: "completed",
                reconciled: true,
                txHash: previousTxHash,
                blockNumber: existingReceipt.blockNumber,
            };
        }

        // 5. Submit revocation transaction to RevocationRegistry.
        const registryWrite = registryWriteFn();
        const tx = await registryWrite.revoke(
            validated.assetContract,
            validated.tokenId,
            validated.evidenceHash
        );
        const txHash = extractTxHash(tx);

        if (txHash) {
            await recordAuditEvent(
                event,
                REVOCATION_SUBMITTED_EVENT_TYPE,
                {
                    outbox_id: event.id,
                    dedupe_key: event.dedupe_key,
                    transaction_hash: txHash,
                    asset_contract: validated.assetContract,
                    token_id: validated.tokenIdString,
                    evidence_hash: validated.evidenceHash,
                    chain_id: validated.chainId,
                },
                deps,
                logger
            );
        }

        // 6. Wait for transaction confirmation with bounded timeout.
        const receipt = await waitForReceiptWithTimeout(
            tx,
            config.confirmTimeoutMs,
            txHash
        );

        if (!receipt || receipt.status !== 1) {
            throw new WorkerError(
                "TX_REVERTED",
                "Revocation transaction reverted on-chain",
                { permanent: true, txHash }
            );
        }

        // 7. Post-confirmation on-chain verification.
        const postCheck = await verifyOnChainRevocationState(
            registryRead,
            validated.assetContract,
            validated.tokenId,
            validated.evidenceHash
        );

        if (postCheck.state === "conflict") {
            throw new WorkerError(
                "EVIDENCE_HASH_CONFLICT",
                "Post-confirmation on-chain evidence hash conflicts with requested hash",
                { permanent: true, txHash }
            );
        }

        if (postCheck.state !== "matched") {
            throw new WorkerError(
                "ONCHAIN_STATE_MISMATCH",
                "Transaction confirmed but on-chain revocation record is not yet visible",
                { permanent: false, txHash }
            );
        }

        await markCompleted(event, config, deps);
        await recordAuditEvent(
            event,
            REVOCATION_CONFIRMED_EVENT_TYPE,
            {
                outbox_id: event.id,
                dedupe_key: event.dedupe_key,
                transaction_hash: txHash,
                block_number: receipt.blockNumber,
                asset_contract: validated.assetContract,
                token_id: validated.tokenIdString,
                evidence_hash: validated.evidenceHash,
                chain_id: validated.chainId,
                reconciled: false,
            },
            deps,
            logger
        );

        logger("info", "outbox_event_completed", {
            outboxId: event.id,
            assetId: event.asset_id,
            tokenId: validated.tokenIdString,
            txHash,
            blockNumber: receipt.blockNumber,
        });

        return {
            outcome: "completed",
            reconciled: false,
            txHash,
            blockNumber: receipt.blockNumber,
        };
    } catch (rawError) {
        const error = classifyBlockchainError(rawError);
        const failureInfo = await markFailed(event, error, config, deps);

        logger(failureInfo.permanent ? "error" : "warn", "outbox_event_failed", {
            outboxId: event.id,
            assetId: event.asset_id,
            code: error.code,
            attempts: event.attempts,
            permanent: failureInfo.permanent,
            nextAvailableAt: failureInfo.nextAvailableAt?.toISOString?.() ?? null,
            error: sanitizeErrorMessage(error.message),
        });

        return {
            outcome: "failed",
            code: error.code,
            permanent: failureInfo.permanent,
            exhausted: failureInfo.exhausted,
            nextAvailableAt: failureInfo.nextAvailableAt,
        };
    }
}

async function waitForReceiptWithTimeout(tx, timeoutMs, txHash) {
    let timer;
    try {
        return await Promise.race([
            tx.wait(),
            new Promise((_, reject) => {
                timer = setTimeout(() => {
                    reject(
                        new WorkerError(
                            "TX_TIMEOUT",
                            "Timed out waiting for revocation transaction confirmation",
                            { permanent: false, txHash }
                        )
                    );
                }, timeoutMs);
            }),
        ]);
    } finally {
        if (timer) {
            clearTimeout(timer);
        }
    }
}

export function createOutboxWorker(options = {}) {
    const config = loadWorkerConfig(options.config);
    const deps = options.deps ?? {};
    const logger = deps.logger ?? defaultLogger;

    let running = false;
    let timer = null;
    let inFlightPromise = null;

    async function runOnce() {
        if (inFlightPromise) {
            return { skipped: true, claimed: 0, completed: 0, failed: 0 };
        }

        const execute = async () => {
            const events = await claimOutboxEvents(config, deps);
            let completed = 0;
            let failed = 0;

            for (const event of events) {
                const result = await processOutboxEvent(event, config, deps);
                if (result.outcome === "completed") {
                    completed += 1;
                } else {
                    failed += 1;
                }

                if (!running && options.stopBetweenEvents) {
                    break;
                }
            }

            return {
                skipped: false,
                claimed: events.length,
                completed,
                failed,
            };
        };

        inFlightPromise = execute();
        try {
            return await inFlightPromise;
        } finally {
            inFlightPromise = null;
        }
    }

    function scheduleNext() {
        if (!running) {
            return;
        }

        timer = setTimeout(async () => {
            timer = null;
            if (!running) {
                return;
            }

            try {
                await runOnce();
            } catch (error) {
                logger("error", "poll_cycle_error", {
                    error: sanitizeErrorMessage(error?.message),
                });
            }

            scheduleNext();
        }, config.pollIntervalMs);
    }

    async function start() {
        if (running) {
            return;
        }

        running = true;
        logger("info", "worker_started", {
            workerId: config.workerId,
            batchSize: config.batchSize,
            pollIntervalMs: config.pollIntervalMs,
            maxAttempts: config.maxAttempts,
            leaseTimeoutMs: config.leaseTimeoutMs,
        });

        try {
            await runOnce();
        } catch (error) {
            logger("error", "poll_cycle_error", {
                error: sanitizeErrorMessage(error?.message),
            });
        }

        scheduleNext();
    }

    async function stop() {
        if (!running && !inFlightPromise && !timer) {
            return;
        }

        running = false;
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }

        if (inFlightPromise) {
            await inFlightPromise;
        }

        logger("info", "worker_stopped", {
            workerId: config.workerId,
        });
    }

    function getState() {
        return {
            running,
            inFlight: Boolean(inFlightPromise),
            config,
        };
    }

    return {
        start,
        stop,
        runOnce,
        getState,
    };
}
