import { Router } from "express";
import { parseParams } from "../../lib/validate";
import { eventCursor, shiftParams } from "../schemas";
import { latestEventId } from "../events/event.service";
import { streamShiftEvents } from "../events/sse";
import { assertShiftExists, getShiftSnapshot, listShifts } from "./shift.service";

export const shiftRouter = Router();

/** All shifts with their fill count. */
shiftRouter.get("/", async (_req, res) => {
  res.json({ shifts: await listShifts() });
});

/** Shift details, roster, statistics and the event cursor to resume the live stream from. */
shiftRouter.get("/:shiftId", async (req, res) => {
  const { shiftId } = parseParams(req, shiftParams);
  res.set("Cache-Control", "no-store").json(await getShiftSnapshot(shiftId));
});

/**
 * Live stream of shift events (SSE).
 *
 * Resume point, in priority order:
 *  1. `Last-Event-ID` header: sent automatically by EventSource when it reconnects
 *  2. `?after=`: the lastEventId of the snapshot the page was rendered with
 *  3. the latest event: nothing to replay
 */
shiftRouter.get("/:shiftId/events", async (req, res) => {
  const { shiftId } = parseParams(req, shiftParams);
  await assertShiftExists(shiftId);

  const raw = req.get("last-event-id") ?? (req.query.after as string | undefined);
  const cursor = raw ? eventCursor.parse(raw) : await latestEventId(shiftId);

  await streamShiftEvents(req, res, { shiftId, cursor });
});
