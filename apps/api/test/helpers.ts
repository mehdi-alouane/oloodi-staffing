import { prisma } from "../src/lib/prisma";

const MIN = 60_000;

export async function resetDb() {
  await prisma.$executeRaw`TRUNCATE TABLE shift_events, shift_assignments, workers, shifts RESTART IDENTITY CASCADE`;
}

/** Creates a shift starting `startsInMinutes` from now (negative = already started). */
export async function createShift(opts: { capacity?: number; startsInMinutes?: number } = {}) {
  const startsAt = new Date(Date.now() + (opts.startsInMinutes ?? 30) * MIN);
  return prisma.shift.create({
    data: {
      title: "Test shift",
      location: "Test warehouse",
      role: "Picker",
      capacity: opts.capacity ?? 2,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 8 * 60 * MIN),
    },
  });
}

export async function createWorkers(n: number) {
  return Promise.all(
    Array.from({ length: n }, (_, i) =>
      prisma.worker.create({
        data: { name: `Worker ${i + 1}`, email: `worker${i + 1}-${crypto.randomUUID()}@test.dev` },
      }),
    ),
  );
}
