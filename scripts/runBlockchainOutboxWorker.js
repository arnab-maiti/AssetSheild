import "dotenv/config";

import sequelize from "../src/config/db.js";
import { resetBlockchainCache } from "../src/config/blockchain.js";
import {
    createOutboxWorker,
    loadWorkerConfig,
    sanitizeErrorMessage,
} from "../src/workers/blockchainOutbox.worker.js";

async function main() {
    const config = loadWorkerConfig();

    if (!process.env.REVOCATION_REGISTRY_ADDRESS?.trim()) {
        throw new Error(
            "REVOCATION_REGISTRY_ADDRESS is required before starting the live blockchain outbox worker. " +
                "Deploy and verify RevocationRegistry first."
        );
    }

    if (!process.env.PRIVATE_KEY?.trim()) {
        throw new Error(
            "PRIVATE_KEY is required for the blockchain outbox worker signer."
        );
    }

    await sequelize.authenticate();

    const worker = createOutboxWorker({
        config,
        stopBetweenEvents: true,
    });

    let shuttingDown = false;
    const shutdown = async (signal) => {
        if (shuttingDown) {
            return;
        }
        shuttingDown = true;
        console.log(
            JSON.stringify({
                ts: new Date().toISOString(),
                level: "info",
                component: "blockchain-outbox-worker",
                event: "shutdown_signal_received",
                signal,
            })
        );

        try {
            await worker.stop();
            resetBlockchainCache();
            await sequelize.close();
            process.exitCode = 0;
        } catch (error) {
            console.error(
                JSON.stringify({
                    ts: new Date().toISOString(),
                    level: "error",
                    component: "blockchain-outbox-worker",
                    event: "shutdown_error",
                    error: sanitizeErrorMessage(error?.message),
                })
            );
            process.exitCode = 1;
        }
    };

    process.on("SIGINT", () => {
        void shutdown("SIGINT");
    });
    process.on("SIGTERM", () => {
        void shutdown("SIGTERM");
    });

    await worker.start();
}

main().catch(async (error) => {
    console.error(
        JSON.stringify({
            ts: new Date().toISOString(),
            level: "error",
            component: "blockchain-outbox-worker",
            event: "startup_failed",
            error: sanitizeErrorMessage(error?.message),
        })
    );
    resetBlockchainCache();
    try {
        await sequelize.close();
    } catch {
        // Ignore close error on failed startup.
    }
    process.exitCode = 1;
});
