import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

const repoRoot = new URL("../..", import.meta.url).pathname;
// The monorepo keeps one .env at the root; Next.js only looks in apps/web by default.
loadEnvConfig(repoRoot);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Self-contained server bundle for the Docker image.
  output: "standalone",
  // Trace files from the monorepo root so the workspace package is included.
  outputFileTracingRoot: repoRoot,
  // The shared domain package ships TypeScript source.
  transpilePackages: ["@oloodi/shared"],
  turbopack: {
    root: repoRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
