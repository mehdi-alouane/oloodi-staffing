import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { isDomainError, type ApiErrorBody } from "@oloodi/shared";
import { logger } from "../lib/logger";

const send = (res: Parameters<RequestHandler>[1], status: number, error: ApiErrorBody["error"]) =>
  res.status(status).json({ error } satisfies ApiErrorBody);

export const notFoundHandler: RequestHandler = (req, res) =>
  send(res, 404, { code: "NOT_FOUND", message: `No route for ${req.method} ${req.path}.` });

/** Maps every thrown error to the same JSON error shape. Controllers never try/catch. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) return;

  if (err instanceof ZodError) {
    return send(res, 400, {
      code: "VALIDATION_ERROR",
      message: "The request is invalid.",
      issues: err.issues,
    });
  }
  // express.json() parse failures
  if (err?.type === "entity.parse.failed") {
    return send(res, 400, { code: "INVALID_JSON", message: "Request body must be valid JSON." });
  }
  if (isDomainError(err)) {
    return send(res, err.status, { code: err.code, message: err.message });
  }

  logger.error({ err }, "unhandled error");
  return send(res, 500, { code: "INTERNAL", message: "Something went wrong." });
};
