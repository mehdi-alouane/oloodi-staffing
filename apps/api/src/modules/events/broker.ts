import { EventEmitter } from "node:events";
import { Client } from "pg";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { SHIFT_EVENTS_CHANNEL } from "./event.service";

type Wake = () => void;

/**
 * One LISTEN connection per server process, fanned out to every open SSE stream.
 *
 * Notifications carry only { shiftId, id }; subscribers re-read the event log from
 * their own cursor. That makes the broker lossy-safe: a dropped or coalesced
 * notification just means the next wake-up fetches more rows.
 *
 * Because LISTEN/NOTIFY goes through Postgres, this also works with several
 * app instances behind a load balancer.
 */
class ShiftEventBroker {
  private client: Client | null = null;
  private connecting: Promise<void> | null = null;
  private readonly emitter = new EventEmitter().setMaxListeners(0);
  private retryMs = 500;

  async subscribe(shiftId: string, wake: Wake): Promise<() => void> {
    this.emitter.on(shiftId, wake);
    try {
      await this.ensureConnected();
    } catch (err) {
      this.emitter.off(shiftId, wake);
      throw err;
    }
    return () => this.emitter.off(shiftId, wake);
  }

  private ensureConnected(): Promise<void> {
    if (this.client) return Promise.resolve();
    this.connecting ??= this.connect().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private async connect(): Promise<void> {
    const client = new Client({ connectionString: env.DATABASE_URL });
    client.on("notification", (msg) => {
      if (msg.channel !== SHIFT_EVENTS_CHANNEL || !msg.payload) return;
      try {
        const { shiftId } = JSON.parse(msg.payload) as { shiftId: string };
        this.emitter.emit(shiftId);
      } catch {
        // Ignore malformed payloads.
      }
    });
    client.on("error", (err) => {
      logger.warn({ err: err.message }, "realtime listener error");
      this.handleDisconnect(client);
    });
    client.on("end", () => this.handleDisconnect(client));

    await client.connect();
    await client.query(`LISTEN ${SHIFT_EVENTS_CHANNEL}`);
    this.client = client;
    this.retryMs = 500;

    // After a reconnect, wake everyone so they catch up on anything we missed.
    for (const shiftId of this.emitter.eventNames()) this.emitter.emit(shiftId);
  }

  /** Stops listening (graceful shutdown and tests). */
  async close(): Promise<void> {
    const client = this.client;
    this.client = null;
    this.emitter.removeAllListeners();
    await client?.end().catch(() => {});
  }

  private handleDisconnect(client: Client) {
    if (this.client !== client) return;
    this.client = null;
    client.end().catch(() => {});
    if (this.emitter.eventNames().length === 0) return;
    const delay = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, 10_000);
    setTimeout(() => {
      this.ensureConnected().catch((err) =>
        logger.error({ err: (err as Error).message }, "realtime reconnect failed"),
      );
    }, delay);
  }
}

const globalForBroker = globalThis as unknown as { shiftEventBroker?: ShiftEventBroker };
export const broker = (globalForBroker.shiftEventBroker ??= new ShiftEventBroker());
