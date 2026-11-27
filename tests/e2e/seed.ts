import { execSync } from "node:child_process";

export const API_URL = "http://localhost:4100";
export const SHIFT_ID = "3f9c2a7e-6b1d-4e8a-9c5f-2d7b8e4a1c06";
export const WORKERS = {
  amina: "11111111-1111-4111-8111-111111111111",
  lucas: "22222222-2222-4222-8222-222222222222",
  sofia: "33333333-3333-4333-8333-333333333333",
  karim: "44444444-4444-4444-8444-444444444444",
  emma: "55555555-5555-4555-8555-555555555555",
  noah: "66666666-6666-4666-8666-666666666666",
};

/** Resets the test database to the demo dataset. */
export function reseed() {
  execSync("npm run db:setup -w @oloodi/api", {
    stdio: "pipe",
    env: {
      ...process.env,
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? "postgres://oloodi:oloodi@localhost:5433/oloodi_test",
    },
  });
}
