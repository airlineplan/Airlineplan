import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import * as XLSX from "xlsx";

const root = fileURLToPath(new URL("../../", import.meta.url));
let server, browser, endpoint, token, context, page, networkId;
const testTimeout = { timeout: 45_000 };

async function api(path, method = "GET", body) {
  const response = await fetch(endpoint + path, {
    method,
    headers: { "x-access-token": token, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  assert.equal(response.ok, true, `${method} ${path} returned ${response.status}: ${response.ok ? "" : await response.text()}`);
  return response;
}

async function openHomepage({ timezoneId, theme, viewport }) {
  const browserContext = await browser.newContext({ timezoneId, viewport, acceptDownloads: true });
  await browserContext.addInitScript(({ accessToken, preference }) => {
    localStorage.setItem("accessToken", accessToken);
    localStorage.setItem("theme", preference);
  }, { accessToken: token, preference: theme });
  const tab = await browserContext.newPage();
  await tab.goto(endpoint + "/homepage");
  return { browserContext, tab };
}

async function tabButton(tab, name) {
  const mobileMenu = tab.getByRole("button", { name: "Open Airlineplan menu" });
  if (await mobileMenu.isVisible()) await mobileMenu.click();
  await tab.getByRole("button", { name, exact: true }).click();
}

before(async () => {
  const script = fileURLToPath(new URL("../../AirlineBackend/__tests__/helpers/scheduleTestApp.js", import.meta.url));
  server = fork(script, [], {
    cwd: root,
    env: {
      ...process.env, TZ: "America/Los_Angeles", NODE_ENV: "test", DOTENV_CONFIG_PATH: "unused-test.env",
      FRONTEND_DIST_PATH: process.env.SCHEDULE_BROWSER_DIST || fileURLToPath(new URL("../dist", import.meta.url)),
    },
  });
  const fixture = await Promise.race([
    once(server, "message").then(([message]) => message),
    once(server, "exit").then(([code]) => { throw new Error(`Local browser test server exited with code ${code}`); }),
  ]);
  ({ baseURL: endpoint, token } = fixture);
  browser = await chromium.launch({ channel: process.env.SCHEDULE_BROWSER_CHANNEL || undefined });
  ({ browserContext: context, tab: page } = await openHomepage({
    timezoneId: "Pacific/Auckland", theme: "light", viewport: { width: 1440, height: 950 },
  }));
}, { timeout: 30_000 });

after(async () => {
  await browser?.close();
  if (server?.connected) {
    server.send("close");
    await once(server, "exit");
  }
});

async function waitForSta(form, expected, label) {
  await form.getByText(new RegExp(`Calculated STA ${expected}`)).waitFor();
  assert.equal(await form.getByLabel(label, { exact: true }).inputValue(), expected);
}

test("create DEL–SIN through Network and refresh the persisted schedule", testTimeout, async () => {
  await tabButton(page, "Network");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Add", exact: true }).last().click();
  const form = page.locator("#add-network-form");
  for (const [field, value] of [
    ["flight", "B200"], ["depStn", "DEL"], ["arrStn", "SIN"], ["variant", "737-8"],
    ["domINTL", "INTL"],
    ["std", "09:00"], ["bt", "0500"], ["effFromDt", "01-Nov-2026"], ["effToDt", "31-Jan-2027"],
    ["dow", "12345"],
  ]) await form.locator(`[name="${field}"]`).fill(value);
  await waitForSta(form, "16:30", "STA (Local)");
  await form.getByLabel("STA (Local)", { exact: true }).fill("14:00");
  await form.getByText("Enter the calculated STA to match the route and block duration.", { exact: false }).waitFor();
  assert.equal(await form.getByLabel("STA (Local)", { exact: true }).inputValue(), "14:00");
  await form.getByRole("button", { name: "Use calculated STA" }).click();
  const [saved] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/add-Data")),
    page.getByRole("button", { name: "Submit Record" }).click(),
  ]);
  assert.equal(saved.status(), 201);
  const { data } = await saved.json();
  networkId = data._id;
  await page.getByRole("row").filter({ hasText: "B200" }).getByText("16:30", { exact: true }).waitFor();
  await page.reload();
  await tabButton(page, "Network");
  await page.getByRole("row").filter({ hasText: "B200" }).getByText("16:30", { exact: true }).waitFor();
  assert.equal((await (await api(`/products/${networkId}`)).json()).sta, "16:30");
});

test("edit block time, reopen the row and check persisted STA", testTimeout, async () => {
  const row = page.getByRole("row").filter({ hasText: "B200" });
  await row.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Update Selected" }).click();
  const form = page.locator("[data-network-modal] form");
  await waitForSta(form, "16:30", "STA (LT)");
  await form.getByLabel("Block time", { exact: true }).fill("05:30");
  await waitForSta(form, "17:00", "STA (LT)");
  const [saved] = await Promise.all([
    page.waitForResponse((response) => response.url().includes("/update-data/")),
    form.getByRole("button", { name: "Save Changes" }).click(),
  ]);
  assert.equal(saved.status(), 200);
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await row.getByText("17:00", { exact: true }).waitFor();
  assert.equal((await (await api(`/products/${networkId}`)).json()).sta, "17:00");
});

test("weekly Dashboard and FLGTs Excel reconcile for the selected reporting dates", testTimeout, async () => {
  const seed = {
    flight: "A101", depStn: "DEL", arrStn: "BOM", std: "08:30", bt: "02:30",
    variant: "737-8", effFromDt: "2026-11-02", effToDt: "2026-11-08", dow: "12345", domINTL: "dom",
  };
  await api("/add-Data", "POST", seed);
  const sectors = await (await api("/sectors")).json();
  for (const [number, capacity] of [
    ["B200", { paxCapacity: "180", paxLF: "95", gcd: "4150" }],
    ["A101", { paxCapacity: "186", paxLF: "90", gcd: "1100" }],
  ]) {
    const sector = sectors.find((item) => item.flight === number);
    assert.ok(sector);
    await api(`/update-sectore/${sector._id}`, "PUT", capacity);
  }
  await tabButton(page, "Dashboard");
  await page.getByLabel("Report from").fill("02-Nov-2026");
  const [response] = await Promise.all([
    page.waitForResponse((request) => request.url().includes("toDate=2026-11-08")),
    page.getByLabel("Report through").fill("08-Nov-2026"),
  ]);
  assert.equal(response.status(), 200);
  const report = page.getByRole("region", { name: "Dashboard report" });
  await report.getByText("08-Nov-2026", { exact: true }).waitFor();
  const expected = {
    Seats: 5 * (180 + 186), Pax: 5 * (171 + 167), ASK: 5 * (180 * 4150 + 186 * 1100),
    RSK: 5 * (171 * 4150 + 167 * 1100),
  };
  for (const [label, count] of [["Seats", expected.Seats], ["Pax", expected.Pax]]) {
    assert.equal(Number((await report.getByRole("row").filter({
      has: report.getByRole("rowheader", { name: label, exact: true }),
    }).getByRole("cell").innerText()).replaceAll(",", "")), count);
  }
  for (const [label, expectedValue] of [
    ["Pax SF", Math.round(100 * expected.Pax / expected.Seats)], ["Pax LF", Math.round(100 * expected.RSK / expected.ASK)],
  ]) {
    const ratio = report.getByRole("row").filter({ has: report.getByRole("rowheader", { name: label, exact: true }) });
    assert.equal(await ratio.getByRole("cell").innerText(), `${expectedValue}%`);
  }
  await tabButton(page, "FLGTs");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download Excel" }).click(),
  ]);
  const workbook = XLSX.readFile(await download.path());
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets["My-Product"])
    .filter((row) => row.Date >= "2026-11-02" && row.Date <= "2026-11-08");
  assert.equal(rows.length, 10);
  assert.ok(rows.filter((row) => row["Flight #."] === "B200").every((row) => row["STA(LT)"] === "17:00"));
  for (const [column, count] of [["Seats.", expected.Seats], ["Pax", expected.Pax], ["ASK", expected.ASK], ["RSK", expected.RSK]]) {
    assert.equal(rows.reduce((sum, row) => sum + row[column], 0), count);
  }
});

test("sticky report column and section headings hold at desktop and mobile sizes in both themes", testTimeout, async () => {
  await tabButton(page, "Dashboard");
  for (const [theme, width] of [["light", 1440], ["dark", 390]]) {
    const candidate = theme === "light" ? { browserContext: context, tab: page } : await openHomepage({
      timezoneId: "Europe/London", theme, viewport: { width, height: 860 },
    });
    try {
      if (theme === "dark") await tabButton(candidate.tab, "Dashboard");
      const report = candidate.tab.getByRole("region", { name: "Dashboard report" });
      await report.getByRole("rowheader", { name: "Stations Served", exact: true }).waitFor();
      const layout = await report.evaluate((container) => {
        container.scrollLeft = 583;
        container.scrollTop = 24;
        const head = container.querySelector("thead th");
        const labels = [...container.querySelectorAll("tbody th")].filter((cell) =>
          ["Traffic", "Cargo", "Stations Served"].includes(cell.textContent.trim()));
        const border = container.getBoundingClientRect().left;
        const check = (cell) => {
          const box = cell.getBoundingClientRect();
          const visible = document.elementFromPoint(box.right - 7, (box.top + box.bottom) / 2);
          return [Math.abs(box.left - border) < 2,
            !getComputedStyle(cell).backgroundColor.startsWith("rgba("),
            visible === cell || cell.contains(visible)];
        };
        const dates = [...container.querySelectorAll("thead th:not(:first-child)")];
        const values = [...labels.find((cell) => cell.textContent.trim() === "Stations Served").parentElement.querySelectorAll("td")];
        return {
          x: container.scrollLeft, y: container.scrollTop, dateCount: dates.length,
          head: check(head), labels: labels.map(check),
          aligned: dates.every((date, index) => Math.abs(date.getBoundingClientRect().left - values[index].getBoundingClientRect().left) < 1),
        };
      });
      assert.ok(layout.x > 0 && layout.y > 0 && layout.dateCount >= 10);
      assert.deepEqual(layout.head, [true, true, true]);
      assert.equal(layout.labels.length, 3);
      assert.ok(layout.labels.every((label) => label.every(Boolean)), JSON.stringify(layout));
      assert.equal(layout.aligned, true);
    } finally {
      if (theme === "dark") await candidate.browserContext.close();
    }
  }
});
