import type { Request, Response } from "express";
import { logger } from "../../lib/logger";
import { broker } from "./broker";
import { listEventsAfter } from "./event.service";

const HEARTBEAT_MS = 15_000;
const RETRY_MS = 3_000;
const PAGE_SIZE = 500;

/** Open streams, so tests (and shutdown) can force-close them. */
const openStreams = new Set<() => void>();

/** Closes every open stream; clients reconnect with Last-Event-ID. */
export function dropAllStreams(): number {
  const count = openStreams.size;
  for (const close of [...openStreams]) close();
  return count;
}

/**
 * Streams a shift's events as Server-Sent Events, starting after `cursor`.
 *
 * Gap-free by construction: subscribe first, then replay from the cursor. Every
 * wake-up (initial replay, notification, listener reconnect) runs the same
 * "fetch rows with id > cursor" step on one promise chain, so each event is
 * sent exactly once and in order.
 */
export async function streamShiftEvents(
  req: Request,
  res: Response,
  opts: { shiftId: string; cursor: number },
): Promise<void> {
  let cursor = opts.cursor;
  let closed = false;
  let chain = Promise.resolve();
  let unsubscribe: (() => void) | undefined;

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    // Disable proxy buffering (nginx and friends) so events flush immediately.
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write(`retry: ${RETRY_MS}\n: connected\n\n`);

  const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);

  const close = () => {
    if (closed) return;
    closed = true;
    openStreams.delete(close);
    clearInterval(heartbeat);
    unsubscribe?.();
    res.end();
  };
  openStreams.add(close);
  req.on("close", close);

  const drain = () => {
    chain = chain
      .then(async () => {
        while (!closed) {
          const events = await listEventsAfter(opts.shiftId, cursor, PAGE_SIZE);
          for (const event of events) {
            res.write(`id: ${event.id}\ndata: ${JSON.stringify(event)}\n\n`);
            cursor = event.id;
          }
          if (events.length < PAGE_SIZE) break;
        }
      })
      .catch((err) => {
        logger.error({ err }, "sse: failed to read events");
        close();
      });
  };

  try {
    unsubscribe = await broker.subscribe(opts.shiftId, drain);
  } catch (err) {
    logger.error({ err }, "sse: could not subscribe");
    close();
    return;
  }
  if (closed) {
    unsubscribe();
    return;
  }
  drain();
}
