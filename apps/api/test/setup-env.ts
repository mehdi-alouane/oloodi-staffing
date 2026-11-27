import { config } from "dotenv";

// Point the app at the test database before any module reads process.env.
config({ path: "../../.env", quiet: true });
process.env.NODE_ENV = "test";
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://oloodi:oloodi@localhost:5433/oloodi_test";
