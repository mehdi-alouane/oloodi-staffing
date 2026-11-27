import { prisma } from "../src/lib/prisma";
import { DEMO, seedDemoData } from "./seed-data";

const web = process.env.WEB_URL ?? "http://localhost:3000";

seedDemoData()
  .then(() => {
    console.log("Seeded demo data.");
    console.log(`  Manager: ${web}/manager/shifts/${DEMO.shiftId}`);
    console.log(`  Worker:  ${web}/worker/shifts/${DEMO.shiftId}`);
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
