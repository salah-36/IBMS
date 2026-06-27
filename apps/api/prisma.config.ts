import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { defineConfig, env } from "prisma/config";

const localEnvPath = fileURLToPath(new URL(".env", import.meta.url));
const rootEnvPath = fileURLToPath(new URL("../../.env", import.meta.url));

if (existsSync(localEnvPath)) {
  dotenv.config({ path: localEnvPath, override: false });
}
if (existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath, override: false });
}

export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
  datasource: {
    url: env("DATABASE_URL")
  },
  migrations: {
    path: path.join("prisma", "migrations"),
    seed: "tsx prisma/seed.ts"
  }
});
