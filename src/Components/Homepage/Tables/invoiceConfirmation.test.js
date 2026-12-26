import assert from "node:assert/strict";
import { test } from "node:test";
import { invoiceLineFromCandidate, invoiceReviewTotal, editValue, chooseValues, product, summary, validLine } from "./invoiceConfirmation.js";

test("sample invoice suggestions preserve amounts and select the correct engine account", () => {
  const settings = [{ mrAccId: "ENG1", schMxEvent: "Engine PR", sn: "749014" }, { mrAccId: "ENG2", schMxEvent: "Engine PR", sn: "749015" }];
  const line = invoiceLineFromCandidate({ schMxEvent: "Engine PR", sn: "749015", rate: 190.33, utilisation: 269.36, amount: 51267.29 }, settings);
  assert.equal(line.mrAccId, "ENG2"); assert.equal(line.rate, 190.33); assert.equal(line.utilisation, 269.36); assert.equal(line.contribution, 51267.29);
  assert.equal(line.extracted.amount, 51267.29);
  assert.equal(invoiceLineFromCandidate({ schMxEvent: "Engine PR", rate: 0, utilisation: 0, amount: 0 }, settings).mrAccId, "");
  assert.equal(invoiceLineFromCandidate({ schMxEvent: "Engine PR", sn: "749015" }, [...settings, { ...settings[1], mrAccId: "DUP" }]).mrAccId, "");
});
test("sample confirmed review lines total exactly USD 187327.91", () => {
  assert.equal(invoiceReviewTotal([12503.58, 8103.30, 4603.06, 30453.83, 27853, 51267.29, 46623.50, 5920.35].map(contribution => ({ contribution }))), 187327.91);
});
const event = {
  supplier: { rate: 280, utilisation: 45, contribution: 12600 },
  baseline: { rate: 273.89, utilisation: 52.383333, contribution: 14347.27 },
  delta: { rate: 6.11, utilisation: -7.383333, contribution: -1747.27 },
};
test("10–13 · source selection and fixed manual amounts, including zero", () => {
  let row = chooseValues({}, event, "baseline");
  assert.equal(row.contribution, 14347.27);
  row = chooseValues(row, event, "supplier");
  assert.equal(row.contribution, 12600);
  row = editValue(editValue(row, "rate", 275), "utilisation", 46);
  assert.equal(row.contribution, 12650);
  row = editValue(row, "contribution", 0);
  assert.ok(validLine(row));
  assert.equal(editValue(row, "rate", 276).contribution, 0);
  assert.equal(editValue(row, "contribution", null, "auto").contribution, 12650);
  assert.equal(product({ rate: 1.005, utilisation: 1 }), 1.01);
  assert.equal(product({ rate: "", utilisation: 0 }), null);
  assert.equal(invoiceReviewTotal([{ contribution: null }]), null);
  assert.ok(!validLine({ ...row, contribution: 1.005 }));
});
test("08, 30 · selection is by source index, independent of grand total and grouped by currency", () => {
  const selected = [{ ...event.supplier, ccy: "USD", sourceIndex: 1 }];
  const review = { events: [event], document: { difference: 280, lines: [10400, 12600, 5220].map((amount, index) =>
    ({ currency: "USD", index, amount, difference: 0 })) } };
  const result = summary(selected, review);
  assert.deepEqual(result.amounts[0], { currency: "USD", invoice: 12600, schedule: 14347.27, accepted: 12600, net: -1747.27, variance: -1747.27, outside: 15620 });
  assert.equal(result.unselected.length, 2);
  assert.equal(result.errors.length, 0);
  review.document.lines[2].currency = "EUR";
  assert.deepEqual(summary(selected, review).amounts.map(row => row.outside), [10400, 5220]);
});
