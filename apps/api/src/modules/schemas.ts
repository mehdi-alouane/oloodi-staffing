import { z } from "zod";

export const shiftParams = z.object({ shiftId: z.uuid() });
export const assignmentParams = shiftParams.extend({ assignmentId: z.uuid() });

export const inviteBody = z.object({ workerId: z.uuid() });

/** Body for worker-initiated actions. `workerId` stands in for an authenticated session. */
export const workerActionBody = z.object({ workerId: z.uuid() });

export const cancelBody = z.discriminatedUnion("actor", [
  z.object({ actor: z.literal("manager") }),
  z.object({ actor: z.literal("worker"), workerId: z.uuid() }),
]);

/** SSE resume cursor: Last-Event-ID header or ?after= query parameter. */
export const eventCursor = z.coerce.number().int().nonnegative();
