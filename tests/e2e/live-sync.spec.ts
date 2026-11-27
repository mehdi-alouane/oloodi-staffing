import { expect, test, type Page } from "@playwright/test";
import { API_URL, SHIFT_ID, WORKERS, reseed } from "./seed";

test.beforeEach(() => reseed());

async function openLive(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByTestId("live-indicator")).toHaveAttribute("data-status", "live");
}

const rowStatus = (manager: Page, workerId: string) =>
  manager.getByTestId(`roster-row-${workerId}`).getByTestId("status-badge");

test("worker actions show up on the manager dashboard without a reload", async ({ browser }) => {
  // Two separate browser contexts = two different people on two devices.
  const manager = await (await browser.newContext()).newPage();
  const worker = await (await browser.newContext()).newPage();

  await openLive(manager, `/manager/shifts/${SHIFT_ID}`);
  await openLive(worker, `/worker/shifts/${SHIFT_ID}?worker=${WORKERS.sofia}`);

  await expect(manager.getByTestId("stat-filled")).toContainText("1");
  await expect(rowStatus(manager, WORKERS.sofia)).toHaveAttribute("data-status", "invited");

  await worker.getByRole("button", { name: "Accept shift" }).click();
  await expect(worker.getByTestId("status-hero")).toHaveAttribute("data-status", "accepted");
  await expect(rowStatus(manager, WORKERS.sofia)).toHaveAttribute("data-status", "accepted");
  await expect(manager.getByTestId("stat-filled")).toContainText("2");

  await worker.getByRole("button", { name: "Check in" }).click();
  await expect(rowStatus(manager, WORKERS.sofia)).toHaveAttribute("data-status", "checked_in");
  await expect(manager.getByTestId("stat-checked-in")).toHaveText("1");
  await expect(manager.getByTestId("activity-feed")).toContainText("Sofia Rossi checked in");
  // Time worked starts counting on the manager's side as soon as she clocks in.
  await expect(
    manager.getByTestId(`roster-row-${WORKERS.sofia}`).getByTestId("worked"),
  ).toHaveText("0 min");
  await expect(manager.getByTestId("total-worked")).toContainText("1 worker");

  await expect(worker.getByTestId("on-shift-timer")).toBeVisible();
  await worker.getByRole("button", { name: "Check out" }).click();
  await expect(rowStatus(manager, WORKERS.sofia)).toHaveAttribute("data-status", "checked_out");
  await expect(
    manager.getByTestId(`roster-row-${WORKERS.sofia}`).getByTestId("worked"),
  ).toBeVisible();
});

test("a manager invitation reaches the worker live", async ({ browser }) => {
  const manager = await (await browser.newContext()).newPage();
  const worker = await (await browser.newContext()).newPage();

  await openLive(worker, `/worker/shifts/${SHIFT_ID}?worker=${WORKERS.karim}`);
  await expect(worker.getByText("You haven’t been invited")).toBeVisible();

  await openLive(manager, `/manager/shifts/${SHIFT_ID}`);
  await manager
    .getByTestId(`roster-row-${WORKERS.karim}`)
    .getByRole("button", { name: "Invite" })
    .click();

  await expect(worker.getByRole("button", { name: "Accept shift" })).toBeVisible();
  await expect(worker.getByText("You’ve been invited to this shift.")).toBeVisible();
});

test("invite all reaches every uninvited worker and skips those who declined", async ({
  browser,
}) => {
  const manager = await (await browser.newContext()).newPage();
  const worker = await (await browser.newContext()).newPage();
  await openLive(worker, `/worker/shifts/${SHIFT_ID}?worker=${WORKERS.karim}`);
  await openLive(manager, `/manager/shifts/${SHIFT_ID}`);

  // Seed: 7 workers, 3 already have an assignment (accepted, declined, invited).
  const button = manager.getByTestId("invite-all");
  await expect(button).toHaveText(/Invite all \(4\)/);
  await button.click();

  await expect(manager.getByText("Invitations sent to 4 workers.")).toBeVisible();
  await expect(manager.getByTestId("stat-invited")).toHaveText("5");
  await expect(rowStatus(manager, WORKERS.lucas)).toHaveAttribute("data-status", "declined");
  await expect(button).toBeDisabled();

  // Karim's open page picks up the invitation live.
  await expect(worker.getByRole("button", { name: "Accept shift" })).toBeVisible();
});

test("when the last slot goes, the other worker sees the shift fill up", async ({ browser }) => {
  const manager = await (await browser.newContext()).newPage();
  await openLive(manager, `/manager/shifts/${SHIFT_ID}`);
  // Capacity 3, one already confirmed: invite three more and let two take the slots.
  for (const id of [WORKERS.karim, WORKERS.emma, WORKERS.noah]) {
    await manager.getByTestId(`roster-row-${id}`).getByRole("button", { name: "Invite" }).click();
    await expect(rowStatus(manager, id)).toHaveAttribute("data-status", "invited");
  }

  const late = await (await browser.newContext()).newPage();
  await openLive(late, `/worker/shifts/${SHIFT_ID}?worker=${WORKERS.noah}`);

  for (const id of [WORKERS.karim, WORKERS.emma]) {
    const p = await (await browser.newContext()).newPage();
    await openLive(p, `/worker/shifts/${SHIFT_ID}?worker=${id}`);
    await p.getByRole("button", { name: "Accept shift" }).click();
    await expect(p.getByTestId("status-hero")).toHaveAttribute("data-status", "accepted");
  }

  // Noah's page updated by itself: the button now says the shift is full.
  await expect(late.getByTestId("positions-left")).toContainText("All 3 positions are filled");
  await late.getByRole("button", { name: "Shift is full" }).click();
  await expect(late.getByText("all positions on this shift have been filled")).toBeVisible();
  await expect(manager.getByTestId("stat-filled")).toContainText("3");
});

test("the dashboard catches up on changes made while it was disconnected", async ({
  browser,
  request,
}) => {
  const manager = await (await browser.newContext()).newPage();
  await openLive(manager, `/manager/shifts/${SHIFT_ID}`);
  const worker = await (await browser.newContext()).newPage();
  await openLive(worker, `/worker/shifts/${SHIFT_ID}?worker=${WORKERS.sofia}`);

  // Cut every live connection, then change something before clients reconnect (retry is 3s).
  const drop = await request.post(`${API_URL}/__test__/drop-streams`);
  expect((await drop.json()).dropped).toBeGreaterThanOrEqual(2);
  await expect(manager.getByTestId("live-indicator")).toHaveAttribute("data-status", "reconnecting");
  await expect(manager.getByTestId("connection-banner")).toBeVisible();

  // Declining gives up the spot, so it asks first.
  await worker.getByRole("button", { name: "Decline" }).click();
  const dialog = worker.getByRole("alertdialog", { name: "Decline this shift?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Decline shift" }).click();
  await expect(dialog).toBeHidden();
  await expect(worker.getByTestId("status-hero")).toHaveAttribute("data-status", "declined");

  // The manager reconnects with Last-Event-ID and receives the missed event.
  await expect(manager.getByTestId("live-indicator")).toHaveAttribute("data-status", "live", {
    timeout: 10_000,
  });
  await expect(manager.getByTestId("connection-banner")).toBeHidden();
  await expect(rowStatus(manager, WORKERS.sofia)).toHaveAttribute("data-status", "declined");
  await expect(manager.getByTestId("activity-feed")).toContainText("Sofia Rossi declined");
});

test("the manager can filter the roster and must confirm a removal", async ({ page }) => {
  await openLive(page, `/manager/shifts/${SHIFT_ID}`);
  const row = (id: string) => page.getByTestId(`roster-row-${id}`);

  // Clicking a stat card filters the table; clicking it again clears the filter.
  await page.getByTestId("stat-invited-filter").click();
  await expect(row(WORKERS.sofia)).toBeVisible();
  await expect(row(WORKERS.karim)).toBeHidden();
  await page.getByTestId("stat-invited-filter").click();
  await expect(row(WORKERS.karim)).toBeVisible();

  await page.getByTestId("roster-search").fill("karim");
  await expect(row(WORKERS.karim)).toBeVisible();
  await expect(row(WORKERS.sofia)).toBeHidden();
  await page.getByTestId("roster-search").fill("");

  // Withdrawing asks first; "Keep" backs out without changing anything.
  const dialog = page.getByRole("alertdialog", { name: "Withdraw Sofia Rossi’s invitation?" });
  await row(WORKERS.sofia).getByRole("button", { name: "Withdraw" }).click();
  await dialog.getByRole("button", { name: "Keep" }).click();
  await expect(dialog).toBeHidden();
  await expect(rowStatus(page, WORKERS.sofia)).toHaveAttribute("data-status", "invited");

  await row(WORKERS.sofia).getByRole("button", { name: "Withdraw" }).click();
  await dialog.getByRole("button", { name: "Withdraw invitation" }).click();
  await expect(rowStatus(page, WORKERS.sofia)).toHaveAttribute("data-status", "cancelled");
});
