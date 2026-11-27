import cors from "cors";
import express from "express";
import { pinoHttp } from "pino-http";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { prisma } from "./lib/prisma";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { assignmentRouter } from "./modules/assignments/assignment.routes";
import { dropAllStreams } from "./modules/events/sse";
import { shiftRouter } from "./modules/shifts/shift.routes";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(cors({ origin: env.CORS_ORIGIN.split(",").map((o) => o.trim()) }));
  app.use(express.json({ limit: "16kb" }));
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/health" } }));

  app.get("/health", async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  });

  if (env.ENABLE_TEST_ROUTES) {
    // Simulates a network drop for every connected client (E2E reconnection test).
    app.post("/__test__/drop-streams", (_req, res) => {
      res.json({ dropped: dropAllStreams() });
    });
  }

  app.use("/api/shifts", shiftRouter);
  app.use("/api/shifts/:shiftId/assignments", assignmentRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
