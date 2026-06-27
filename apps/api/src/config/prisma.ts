import { PrismaClient, type Prisma } from "@prisma/client";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGliteAdapterFactory } from "prisma-pglite/dist/adapter/prisma-pglite-adapter/pglite.js";
import { env } from "./env.js";

const log: Prisma.LogLevel[] = process.env.NODE_ENV === "development" ? ["query", "warn", "error"] : ["warn", "error"];
const migrationsDirCandidates = [
  resolve(process.cwd(), "prisma", "migrations"),
  resolve(process.cwd(), "apps", "api", "prisma", "migrations"),
  fileURLToPath(new URL("../../prisma/migrations", import.meta.url)),
  fileURLToPath(new URL("../../../prisma/migrations", import.meta.url)),
  fileURLToPath(new URL("../../../../apps/api/prisma/migrations", import.meta.url))
];

type MigrationRecord = { name: string };
type TableExistsRecord = { exists: boolean };

function resolvePglitePath() {
  if (env.PGLITE_DATA_DIR?.startsWith("memory://")) return null;
  if (!env.PGLITE_DATA_DIR) {
    return existsSync(resolve(process.cwd(), "prisma", "schema.prisma"))
      ? resolve(process.cwd(), ".data", "pglite")
      : resolve(process.cwd(), "apps", "api", ".data", "pglite");
  }
  return isAbsolute(env.PGLITE_DATA_DIR) ? env.PGLITE_DATA_DIR : resolve(process.cwd(), env.PGLITE_DATA_DIR);
}

function resolveMigrationsDir() {
  const migrationsDir = migrationsDirCandidates.find((candidate) => existsSync(candidate));
  if (!migrationsDir) {
    throw new Error(`Prisma migrations directory was not found. Checked: ${migrationsDirCandidates.join(", ")}`);
  }
  return migrationsDir;
}

async function applyPgliteMigrations(pglite: PGlite) {
  const migrationsDir = resolveMigrationsDir();
  await pglite.exec(`
    CREATE TABLE IF NOT EXISTS "_ibms_migrations" (
      "name" TEXT PRIMARY KEY,
      "appliedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const migrationNames = (await readdir(migrationsDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const appliedResult = await pglite.query<MigrationRecord>(`SELECT "name" FROM "_ibms_migrations"`);
  const applied = new Set(appliedResult.rows.map((row) => row.name));

  if (!applied.size && migrationNames.length) {
    const existingUserTable = await pglite.query<TableExistsRecord>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'User'
      ) AS "exists"`
    );

    if (existingUserTable.rows[0]?.exists) {
      await pglite.query(`INSERT INTO "_ibms_migrations" ("name") VALUES ($1) ON CONFLICT DO NOTHING`, [migrationNames[0]]);
      applied.add(migrationNames[0]);
    }
  }

  for (const migrationName of migrationNames) {
    if (applied.has(migrationName)) continue;
    const migrationSql = (await readFile(resolve(migrationsDir, migrationName, "migration.sql"), "utf8")).replace(/^\uFEFF/, "");
    await pglite.exec(migrationSql);
    await pglite.query(`INSERT INTO "_ibms_migrations" ("name") VALUES ($1) ON CONFLICT DO NOTHING`, [migrationName]);
  }
}

async function createPrismaClient() {
  if (env.DATABASE_MODE === "pglite") {
    const directDatabaseDirPath = resolvePglitePath();
    if (directDatabaseDirPath) {
      await mkdir(dirname(directDatabaseDirPath), { recursive: true });
    }
    const pglite = directDatabaseDirPath ? new PGlite(directDatabaseDirPath) : new PGlite();
    await pglite.waitReady;
    await applyPgliteMigrations(pglite);

    const adapter = new PrismaPGliteAdapterFactory(pglite);
    return new PrismaClient({ adapter, log });
  }

  return new PrismaClient({ log });
}

export const prisma = await createPrismaClient();

export async function checkDatabase() {
  await prisma.$queryRaw`SELECT 1`;
}
