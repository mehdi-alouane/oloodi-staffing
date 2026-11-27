import { execSync } from "node:child_process";
import { config } from "dotenv";

/** Applies migrations to the test database once per run. */
export default function setup() {
  config({ path: "../../.env", quiet: true });
  const url =
    process.env.TEST_DATABASE_URL ?? "postgres://oloodi:oloodi@localhost:5433/oloodi_test";
  execSync("npx prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: url },
  });
}
