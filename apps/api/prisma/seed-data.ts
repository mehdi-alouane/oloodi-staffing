import { prisma } from "../src/lib/prisma";
import { inviteWorker, transitionAssignment } from "../src/modules/assignments/assignment.service";

// Stable ids so README links and E2E tests can point at known records.
export const DEMO = {
  shiftId: "3f9c2a7e-6b1d-4e8a-9c5f-2d7b8e4a1c06",
  futureShiftId: "8a4e1b2c-5d6f-4a7b-8c9d-0e1f2a3b4c5d",
  workers: {
    amina: "11111111-1111-4111-8111-111111111111",
    lucas: "22222222-2222-4222-8222-222222222222",
    sofia: "33333333-3333-4333-8333-333333333333",
    karim: "44444444-4444-4444-8444-444444444444",
    emma: "55555555-5555-4555-8555-555555555555",
    noah: "66666666-6666-4666-8666-666666666666",
    chloe: "77777777-7777-4777-8777-777777777777",
  },
} as const;

const HOUR = 3_600_000;
const MINUTE = 60_000;

/** Wipes all data and inserts a demo dataset relative to `now`. */
export async function seedDemoData(now = new Date()) {
  await prisma.$executeRaw`TRUNCATE TABLE shift_events, shift_assignments, workers, shifts RESTART IDENTITY CASCADE`;

  const w = DEMO.workers;
  await prisma.worker.createMany({
    data: [
    { id: w.amina, name: "Amina Diallo", email: "amina@example.com", phone: "+1 514 555 0110" },
    { id: w.lucas, name: "Lucas Tremblay", email: "lucas@example.com", phone: "+1 514 555 0111" },
    { id: w.sofia, name: "Sofia Rossi", email: "sofia@example.com", phone: "+1 514 555 0112" },
    { id: w.karim, name: "Karim Haddad", email: "karim@example.com", phone: "+1 514 555 0113" },
    { id: w.emma, name: "Emma Gagnon", email: "emma@example.com", phone: "+1 514 555 0114" },
    { id: w.noah, name: "Noah Bergeron", email: "noah@example.com", phone: "+1 514 555 0115" },
    { id: w.chloe, name: "Chloé Martin", email: "chloe@example.com", phone: "+1 514 555 0116" },
    ],
  });

  // Starts in 30 minutes, so check-in is already open (it opens 60 minutes before).
  const startsAt = new Date(now.getTime() + 30 * MINUTE);
  await prisma.shift.createMany({
    data: [
    {
      id: DEMO.shiftId,
      title: "Evening fulfilment shift",
      location: "Warehouse B · 4200 Rue Saint-Patrick, Montréal",
      role: "Picker / packer",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 8 * HOUR),
      capacity: 3,
    },
    {
      id: DEMO.futureShiftId,
      title: "Weekend event staffing",
      location: "Palais des congrès, Montréal",
      role: "Event crew",
      startsAt: new Date(now.getTime() + 3 * 24 * HOUR),
      endsAt: new Date(now.getTime() + 3 * 24 * HOUR + 6 * HOUR),
      capacity: 4,
    },
    ],
  });

  // A realistic starting point: one booked, one waiting on a reply, one declined.
  const shiftId = DEMO.shiftId;
  const t = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * MINUTE);

  const amina = await inviteWorker({ shiftId, workerId: w.amina, now: t(120) });
  await transitionAssignment({
    shiftId,
    assignmentId: amina.assignment.id,
    action: "accept",
    actor: "worker",
    workerId: w.amina,
    now: t(110),
  });

  const lucas = await inviteWorker({ shiftId, workerId: w.lucas, now: t(90) });
  await transitionAssignment({
    shiftId,
    assignmentId: lucas.assignment.id,
    action: "decline",
    actor: "worker",
    workerId: w.lucas,
    now: t(80),
  });

  await inviteWorker({ shiftId, workerId: w.sofia, now: t(60) });
}
