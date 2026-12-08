import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright";

test("Cost Inputs shows server-calculated reserve drivers, warnings, loading and refresh", { timeout: 45_000 }, async () => {
  const script = fileURLToPath(new URL("../../AirlineBackend/__tests__/helpers/scheduleTestApp.js", import.meta.url));
  const server = fork(script, [], {
    env: {
      ...process.env,
      NODE_ENV: "test",
      MR_BROWSER_FIXTURE: "1",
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
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    page.setDefaultTimeout(10_000);
    await page.addInitScript(accessToken => localStorage.setItem("accessToken", accessToken), token);
    const openSchedule = async () => {
      await page.getByRole("button", { name: "Open Airlineplan menu" }).click();
      await page.getByRole("button", { name: "Cost", exact: true }).click();
      const loaded = page.waitForResponse(response => response.url().endsWith("/cost-config") && response.ok());
      await page.getByRole("button", { name: "Cost input", exact: true }).click();
      return (await (await loaded).json()).data.maintenanceReserveSchedule;
    };
    const checkPosting = async (rows) => {
      const posting = rows.find(row => row.mrAccId === "4" && row.date === "2027-01-01");
      const rendered = page.getByRole("row")
        .filter({ has: page.getByRole("cell", { name: "VT-PQR", exact: true }) })
        .filter({ has: page.getByRole("cell", { name: "50", exact: true }) })
        .filter({ has: page.getByRole("cell", { name: "196895", exact: true }) });
      await rendered.first().waitFor();
      assert.equal(posting.driverValue, 4);
      assert.equal(posting.contribution, 50);
      assert.equal(posting.balance, 196895);
      const cells = await rendered.first().getByRole("cell").allTextContents();
      assert.deepEqual(cells.slice(8, 12), ["4", "50", "0", "196895"]);
      await page.getByText("Mapping unavailable", { exact: true }).first().waitFor();
    };
    await page.goto(baseURL + "/homepage");
    await checkPosting(await openSchedule());

    let release;
    const holdResponse = new Promise(resolve => { release = resolve; });
    const route = "**/cost-config/maintenance-reserve-schedule/generate";
    await page.route(route, async request => {
      await holdResponse;
      await request.fulfill({ status: 500, json: { success: false } });
    });
    await page.getByRole("button", { name: "Generate Schedule" }).click();
    await page.getByRole("button", { name: "Generating..." }).waitFor();
    release();
    await page.getByText("Failed to recalculate the Maintenance Reserve schedule.").waitFor();
    await page.unroute(route);
    const recalculated = page.waitForResponse(response => response.url().endsWith("/maintenance-reserve-schedule/generate") && response.ok());
    await page.getByRole("button", { name: "Generate Schedule" }).click();
    await checkPosting((await (await recalculated).json()).data);

    await page.reload();
    await checkPosting(await openSchedule());

    await page.getByRole("button", { name: "Cancel", exact: true }).first().click();
    await page.route("**/cost-config", request => request.fulfill({ status: 500, json: { success: false } }));
    await page.getByRole("button", { name: "Cost input", exact: true }).click();
    await page.getByText("Schedule unavailable. Reopen Cost Inputs to retry.").waitFor();
    assert.equal(await page.getByRole("button", { name: "Save Changes", exact: true }).isDisabled(), true);
  } finally {
    await browser?.close();
    if (server.connected) {
      server.send("close");
      await once(server, "exit");
    }
  }
});
