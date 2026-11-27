import type { Request } from "express";
import type { ZodType } from "zod";

// Thin wrappers so controllers read as "parse, call service, respond".
// A ZodError thrown here becomes a 400 in the error middleware.

export const parseParams = <T>(req: Request, schema: ZodType<T>): T => schema.parse(req.params);
export const parseBody = <T>(req: Request, schema: ZodType<T>): T => schema.parse(req.body ?? {});
