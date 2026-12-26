import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright";
import fixture from "../../AirlineBackend/__tests__/helpers/invoiceFixture.js";

function textPdf(lines) {
  const stream = lines.length ? `BT /F1 12 Tf 50 750 Td ${lines.map((line, index) => `${index ? '0 -20 Td ' : ''}(${line.replace(/[\\()]/g, '\\$&')}) Tj`).join('\n')} ET` : 'q Q';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
  let text = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(text)); text += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(text);
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(text);
}

test("MR invoice review, manual overrides, navigation, cancellation and reconciliation", { timeout: 120000 }, async () => {
  const server = fork(fileURLToPath(new URL("../../AirlineBackend/__tests__/helpers/scheduleTestApp.js", import.meta.url)), [], {
    env: { ...process.env, NODE_ENV: "test", INVOICE_BROWSER_FIXTURE: "1",
      FRONTEND_DIST_PATH: process.env.SCHEDULE_BROWSER_DIST || fileURLToPath(new URL("../dist", import.meta.url)) },
  });
  let browser, page;
  const screenshots = process.env.INVOICE_SCREENSHOTS;
  const capture = async name => {
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await page.screenshot({ path: screenshots + "/" + name + ".png" });
    }
  };
  try {
    const { baseURL, token } = await Promise.race([once(server, "message").then(([message]) => message),
      once(server, "exit").then(([code]) => { throw new Error("Test server exited " + code); })]);
    browser = await chromium.launch({ channel: process.env.SCHEDULE_BROWSER_CHANNEL || undefined });
    page = await browser.newPage({ viewport: { width: 1280, height: 720 }, timezoneId: process.env.INVOICE_TZ || "America/Los_Angeles" });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(accessToken => localStorage.setItem("accessToken", accessToken), token);
    await page.goto(baseURL + "/homepage");
    const button = name => page.getByRole("button", { name, exact: true });
    await button("Open Airlineplan menu").click();
    await button("Cost").click();
    await button("Cost input").click();
    let implicitSaves = 0;
    page.on("request", request => {
      if (request.method() === "POST" && request.url().endsWith("/cost-config")) implicitSaves++;
    });
    const wizard = page.getByRole("dialog", { name: "Maintenance Reserve invoice", exact: true });
    const click = name => wizard.getByRole("button", { name, exact: true }).click();
    const open = async text => {
      await button("Upload Invoice").click();
      await wizard.getByLabel("Invoice PDF").setInputFiles({ name: "invoice.pdf", mimeType: "application/pdf", buffer: textPdf(text.split("\n")) });
      await click("Confirm month");
      await click("Confirm aircraft");
      await wizard.getByRole("button", { name: /^E1PR/ }).click();
      await click("Review");
      await wizard.getByText(/Review invoice 503949/).waitFor();
      assert.match(await wizard.innerText(), /2027-01-01/);
      assert.equal(await wizard.evaluate(element => element.scrollWidth <= element.clientWidth), true);
      assert.equal(await wizard.getByRole("button", { name: "Apply invoice" }).isEnabled(), true);
    };
    const matching = fixture.text.replace("280.00 45 FH 12,600.00", "273.89 52.383333 FH 14,347.27").replace("28,220.00", "29,967.27");
    await open(matching);
    assert.match(await wizard.innerText(), /Schedule differences · 0 of 1 events/);
    await capture("matching");
    await click("Cancel");
    await open(fixture.text.replace("12,600.00", "13,000.00"));
    assert.match(await wizard.innerText(), /\+400.00/);
    await capture("arithmetic");
    await click("Cancel");
    await open(fixture.text);
    const content = await wizard.innerText();
    for (const expected of ["+6.11", "-7.383333", "-1,747.27", "15,620.00", "28,220.00", "Grand total verified"]) assert.ok(content.includes(expected), expected);
    await capture("variance");
    await click("Add another event");
    await wizard.getByRole("button", { name: /^SI / }).click();
    await click("Review");
    await wizard.getByText(/SI differs from schedule/).waitFor();
    assert.match(await wizard.innerText(), /\+6.00 USD\/MONTH/);
    assert.equal(await wizard.getByRole("button", { name: "Apply invoice" }).isEnabled(), true);
    await wizard.getByRole("article").filter({ hasText: "SI · MR 1" }).getByText("Remove event").click();
    await wizard.getByText("Selected", { exact: false }).first().waitFor();
    await wizard.getByRole("article").filter({ hasText: "SI · MR 1" }).waitFor({ state: "detached" });
    await click("Use schedule values");
    const field = name => wizard.getByLabel("E1PR · MR 2 final " + name);
    assert.equal(await field("contribution").inputValue(), "14347.27");
    const contributionSource = wizard.getByLabel("E1PR · MR 2 Contribution source");
    await contributionSource.selectOption("supplier");
    await contributionSource.selectOption("baseline");
    await click("Back");
    await click("Review");
    await field("rate").fill("275");
    assert.equal(await field("contribution").inputValue(), "14347.27", "Back must retain an explicitly fixed schedule amount");
    await click("Accept invoice values");
    assert.equal(await field("contribution").inputValue(), "12600");
    await click("Enter custom values");
    await field("rate").fill("275");
    await field("utilisation").fill("46");
    assert.equal(await field("contribution").inputValue(), "12650");
    await field("contribution").fill("12651");
    await field("rate").fill("276");
    assert.equal(await field("contribution").inputValue(), "12651");
    await wizard.getByText(/Final arithmetic warning/).waitFor();
    await click("Back");
    await click("Review");
    await wizard.getByText(/Final arithmetic warning/).waitFor();
    assert.equal(await field("contribution").inputValue(), "12651");
    await click("Cancel");
    await page.setViewportSize({ width: 1366, height: 768 });
    await open(fixture.text);
    assert.equal(await field("contribution").inputValue(), "12600");
    await field("rate").fill("275");
    await field("utilisation").fill("46");
    await field("utilisation").blur();
    await capture("custom");
    assert.equal(implicitSaves, 0, "opening the invoice must not reprice Actual flights");
    const headers = { "x-access-token": token };
    const config = (await (await page.request.get(baseURL + "/cost-config", { headers })).json()).data;
    config.leasedReserve.find(row => row.mrAccId === "2").setRate = 274;
    assert.ok((await page.request.post(baseURL + "/cost-config", { headers, data: config })).ok());
    await click("Apply invoice");
    await wizard.getByText(/Review the refreshed comparison/).waitFor();
    assert.match(await wizard.innerText(), /274.00/);
    assert.equal(await field("contribution").inputValue(), "12650");
    await capture("stale");
    config.leasedReserve.find(row => row.mrAccId === "2").setRate = 273.89;
    assert.ok((await page.request.post(baseURL + "/cost-config", { headers, data: config })).ok());
    await click("Apply invoice");
    await wizard.getByText("273.89", { exact: true }).waitFor();
    await click("Apply invoice");
    await wizard.getByText(/Master Table · Reconciled/).waitFor();
    assert.match(await wizard.innerText(), /12,650.00/);
    await capture("reconciliation");
    assert.deepEqual(errors, []);
  } catch (error) {
    if (page) {
      console.error((await page.locator("body").innerText()).slice(-1800));
      await capture("failure");
    }
    throw error;
  } finally {
    await browser?.close();
    if (server.connected) { server.send("close"); await once(server, "exit"); }
  }
});
