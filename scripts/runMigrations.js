
import "dotenv/config";

import { Pool } from "pg";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const migrationDirectory = path.resolve(
  __dirname,
  "../db/migrations"
);

const pool = new Pool({
  connectionString: process.env.DB_URL,
});

const baselineMigrations = [
  {
    name: "002_authentication.sql",
    columns: {
      authorities: ["email", "password_hash", "is_active"],
    },
    indexes: ["authorities_email_unique_idx"],
  },
  {
    name: "003_asset_reliability.sql",
    columns: {
      assets: [
        "idempotency_key",
        "mint_attempts",
        "mint_started_at",
        "mint_confirmed_at",
        "mint_error",
      ],
    },
    indexes: [
      "assets_idempotency_key_unique_idx",
      "assets_pending_mint_idx",
      "assets_tx_hash_idx",
    ],
  },
];

async function verifyColumns(client, requiredColumns) {
  for (const [table, columns] of Object.entries(requiredColumns)) {
    const result = await client.query(
      `
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = $1
          AND column_name = ANY($2::text[])
      `,
      [table, columns]
    );

    const found = new Set(result.rows.map((row) => row.column_name));

    const missing = columns.filter((column) => !found.has(column));

    if (missing.length > 0) {
      throw new Error(
        `Migration verification failed. Table ${table} is missing columns: ${missing.join(", ")}`
      );
    }
  }
}

async function verifyIndexes(client, requiredIndexes) {
  const result = await client.query(
    `
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname = ANY($1::text[])
    `,
    [requiredIndexes]
  );

  const found = new Set(result.rows.map((row) => row.indexname));

  const missing = requiredIndexes.filter((index) => !found.has(index));

  if (missing.length > 0) {
    throw new Error(
      `Migration verification failed. Missing indexes: ${missing.join(", ")}`
    );
  }
}

async function baselineExistingMigrations(client) {
  for (const migration of baselineMigrations) {
    await verifyColumns(client, migration.columns);
    await verifyIndexes(client, migration.indexes);

    await client.query(
      `
        INSERT INTO public.schema_migrations (filename)
        VALUES ($1)
        ON CONFLICT (filename) DO NOTHING
      `,
      [migration.name]
    );

    console.log(`Verified existing migration: ${migration.name}`);
  }
}

async function applyMigration(client, filename) {
  const existing = await client.query(
    `
      SELECT filename
      FROM public.schema_migrations
      WHERE filename = $1
    `,
    [filename]
  );

  if (existing.rowCount > 0) {
    console.log(`Already applied: ${filename}`);
    return;
  }

  const migrationPath = path.join(migrationDirectory, filename);
  const sql = await readFile(migrationPath, "utf8");

  if (!sql.trim()) {
    throw new Error(`Migration file is empty: ${filename}`);
  }

  await client.query(sql);

  await client.query(
    `
      INSERT INTO public.schema_migrations (filename)
      VALUES ($1)
    `,
    [filename]
  );

  console.log(`Applied migration: ${filename}`);
}

async function runMigrations() {
  if (!process.env.DB_URL) {
    throw new Error("DB_URL is missing from environment variables.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Prevent two migration runners from executing concurrently.
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      ["assetshield_schema_migrations"]
    );

    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await baselineExistingMigrations(client);

    await applyMigration(
      client,
      "004_blockchain_outbox.sql"
    );

    await applyMigration(
      client,
      "005_google_auth.sql"
    );

    await client.query("COMMIT");

    console.log("Database migrations completed successfully.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

try {
  await runMigrations();
} catch (error) {
  console.error("Migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
