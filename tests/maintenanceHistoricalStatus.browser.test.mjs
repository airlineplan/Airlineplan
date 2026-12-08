import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright";

test("Maintenance Status displays before, on and after a saved baseline in the date picker", { timeout: 45_000 }, async () => {
  const script = fileURLToPath(new URL("../../AirlineBackend/__tests__/helpers/scheduleTestApp.js", import.meta.url));
  const server = fork(script, [], {
    env: {
      ...process.env,
      MAINTENANCE_STATUS_BROWSER_FIXTURE: "1",
      FRONTEND_DIST_PATH: process.env.SCHEDULE_BROWSER_DIST || fileURLToPath(new URL("../dist", import.meta.url)),
    },
  });
  let browser;
  try {
    const { baseURL, token } = await Promise.race([
      once(server, "message").then(([message]) => message),
      once(server, "exit").then(([code]) => { throw new Error(`Test server exited with code ${code}`); }),
    ]);
    browser = await chromium.launch({ channel: process.env.SCHEDULE_BROWSER_CHANNEL || undefined });
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, timezoneId: "America/Los_Angeles" });
    page.setDefaultTimeout(10_000);
    await page.addInitScript(accessToken => localStorage.setItem("accessToken", accessToken), token);
    await page.goto(baseURL + "/homepage");
    await page.getByRole("button", { name: "Open Airlineplan menu" }).click();
    await page.getByRole("button", { name: "Maintenance", exact: true }).click();

    const input = page.getByRole("textbox", { name: "Maintenance reporting date" });
    const row = page.getByRole("row").filter({ has: page.getByRole("cell", { name: "VT-HST", exact: true }) });
    for (const [date, values, source] of [
      ["2026-12-01", ["95", "48", "18", "—"], "Lifetime counters reconstructed from historical utilisation. Other counters require a saved status."],
      ["2026-12-03", ["100", "50", "20", "10"], "Saved status"],
      ["2026-12-04", ["104", "51", "21", "14"], "Projected"],
      ["2026-11-25", ["—", "—", "—", "—"], "Historical counters unavailable because utilisation or baseline values are incomplete."],
    ]) {
      await input.fill(date);
      await input.press("Tab");
      await row.getByText(source, { exact: true }).waitFor();
      assert.deepEqual((await row.getByRole("cell").allTextContents()).slice(4, 8), values);
    }
  } finally {
    await browser?.close();
    if (server.connected) {
      server.send("close");
      await once(server, "exit");
    }
  }
});
