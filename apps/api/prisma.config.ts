import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// The monorepo keeps a single .env at the root; real environments set DATABASE_URL directly.
config({ path: "../../.env", quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
