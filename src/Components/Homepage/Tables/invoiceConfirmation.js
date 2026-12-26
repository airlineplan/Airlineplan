import Decimal from "decimal.js";
const norm = value => String(value || "").trim().toUpperCase();
export function invoiceLineFromCandidate(candidate, settings) {
  const matches = settings.filter(row => (candidate.mrAccId
    ? norm(row.mrAccId) === norm(candidate.mrAccId)
    : norm(row.schMxEvent) === norm(candidate.schMxEvent)) && (!candidate.sn || norm(row.sn) === norm(candidate.sn)));
  const match = matches.length === 1 ? matches[0] : null;
  return { mrAccId: match?.mrAccId || "", schMxEvent: match?.schMxEvent || candidate.schMxEvent || "", sn: candidate.sn || match?.sn || "",
    rate: candidate.rate ?? "", utilisation: candidate.utilisation ?? "", contribution: candidate.amount ?? "", extracted: candidate };
}

export const fields = ["rate", "utilisation", "contribution"];
export const hasNumber = value => ["string", "number"].includes(typeof value) && String(value).trim() !== "" && Number.isFinite(Number(value));
export const validLine = line => fields.every(field => hasNumber(line[field]) && Number(line[field]) >= 0
  && Number(line[field]) <= Number.MAX_SAFE_INTEGER / 100) && new Decimal(line.contribution).decimalPlaces() <= 2;
export function total(values) {
  return values.every(hasNumber) ? values.reduce((acc, value) => acc.plus(value), new Decimal(0)).toDecimalPlaces(2).toNumber() : null;
}
export function invoiceReviewTotal(lines) {
  return total(lines.map(row => row.contribution));
}
export const product = line => hasNumber(line.rate) && hasNumber(line.utilisation)
  ? new Decimal(line.rate).times(line.utilisation).toDecimalPlaces(2).toNumber() : null;
export const delta = (value, reference) => hasNumber(value) && hasNumber(reference)
  ? new Decimal(value).minus(reference).toDecimalPlaces(2).toNumber() : null;
export function editValue(line, field, value, source = "custom") {
  const next = { ...line, [field]: value ?? "", sources: { ...line.sources, [field]: source } };
  if (field === "contribution") next.override = source !== "auto";
  if (!next.override) {
    next.contribution = product(next) ?? "";
    next.sources.contribution = "auto";
  }
  return next;
}
export function chooseValues(line, event, source) {
  if (source === "custom") return { ...line, sources: { rate: source, utilisation: source, contribution: source } };
  const { rate, utilisation, contribution } = event[source];
  return { ...line, rate, utilisation, contribution, override: false,
    sources: Object.fromEntries(fields.map(field => [field, source])) };
}

export function summary(lines, review) {
  const { document, events } = review;
  const selected = new Set(lines.map(row => row.sourceIndex).filter(index => index != null));
  const unselected = document.lines.filter(row => !selected.has(row.index));
  const arithmetic = [...document.lines, ...events.flatMap((event, i) => lines[i].sourceIndex == null
    ? [{ ...event.arithmetic, amount: event.supplier.contribution, event: lines[i].schMxEvent, currency: lines[i].ccy }] : [])];
  const errors = arithmetic.filter(row => row.difference);
  const differences = events.filter(event => fields.some(field => event.delta[field]));
  const incomplete = events.filter(event => fields.some(field => event.delta[field] == null));
  const currencies = new Set([...lines.map(row => row.ccy), ...unselected.map(row => row.currency)]);
  const amounts = Array.from(currencies, currency => {
    const matching = lines.flatMap((line, index) => line.ccy === currency ? [index] : []);
    const invoice = total(matching.map(index => events[index].supplier.contribution));
    const schedule = total(matching.map(index => events[index].baseline.contribution));
    const accepted = total(matching.map(index => lines[index].contribution));
    const outside = total(unselected.filter(row => row.currency === currency).map(row => row.amount));
    return { currency, invoice, schedule, variance: delta(invoice, schedule), accepted, net: delta(accepted, schedule), outside };
  });
  return { unselected, errors, arithmetic, differences, incomplete, amounts };
}
