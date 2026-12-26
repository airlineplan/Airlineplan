import PropTypes from "prop-types";
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { inputClass, buttonClass } from "./maintenanceFormStyles";
import { fields, summary, delta, product, hasNumber, editValue, chooseValues, validLine } from "./invoiceConfirmation";

const warning = "text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50";
const success = "bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200";
const muted = "text-slate-600 dark:text-slate-300";
const card = "rounded-lg border border-slate-200 dark:border-slate-700";
const action = buttonClass + " !py-1 !px-2";
const labels = { rate: "Rate", utilisation: "Utilisation", contribution: "Contribution" };
function format(value, precision = 2, signed = false) {
  if (!hasNumber(value)) return "Unavailable";
  return Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: precision,
    signDisplay: signed ? "exceptZero" : "auto" });
}
const signed = (value, precision) => format(value, precision, true);
function EventPanel({ line, event, previous, change, remove, edit, readOnly }) {
  const { supplier, baseline, warnings, problem, arithmetic, printedUnit } = event;
  const differences = fields.filter(field => event.delta[field]);
  const mismatch = delta(line.contribution, product(line));
  const incomplete = fields.some(field => event.delta[field] == null);
  const units = { rate: line.ccy + "/" + line.driver, utilisation: line.driver, contribution: line.ccy };
  const set = source => change(chooseValues(line, event, source));
  const title = line.schMxEvent + " · MR " + line.mrAccId;
  return <article className={card + " overflow-hidden"}>
    <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-4 py-2 dark:bg-slate-800">
      <h4 className="mr-auto font-semibold">{title} · SN {line.sn || "—"}</h4>
      {!readOnly && <>
        <button className={action} disabled={!validLine(baseline)} onClick={() => set("baseline")}>Use schedule values</button>
        <button className={action} disabled={!validLine(supplier)} onClick={() => set("supplier")}>Accept invoice values</button>
        <button className={action} onClick={() => set("custom")}>Enter custom values</button>
        <button className={action} onClick={edit}>Edit event</button>
        <button className={action} onClick={remove}>Remove event</button>
      </>}
    </div>
    {problem && <p role="alert" className="px-4 py-2 text-rose-700 dark:text-rose-300">{problem}</p>}
    {warnings.map(text => <p key={text} className={warning + " px-4 py-1"}>{text}</p>)}
    {differences.length > 0 && <p role="status" className={warning + " px-4 py-2"}>
      <AlertTriangle size={16} className="mr-2 inline" />{line.schMxEvent} differs from schedule
      {" · "}{differences.map(field => labels[field] + " " + signed(event.delta[field], field === "utilisation" ? 6 : 2) + " " + units[field]).join(" · ")}
    </p>}
    <div className="overflow-x-auto">
      <table className="w-full text-right">
        <thead className={muted}><tr>{["Field", "Schedule", "Invoice", "Invoice − schedule", "Final value"].map((label, i) =>
          <th key={label} scope="col" className={"px-4 py-1.5 font-medium " + (!i ? "text-left" : "")}>{label}</th>)}</tr></thead>
        <tbody>{fields.map(field => {
          const precision = field === "utilisation" ? 6 : 2;
          const from = line.sources?.[field] || "supplier";
          return <tr key={field} className="border-t border-slate-100 dark:border-slate-800">
            <th scope="row" className="px-4 py-1 text-left font-medium">{labels[field]} <span className={muted + " text-xs"}>{units[field]}</span></th>
            <td className="px-4 py-1">{format(baseline[field], precision)}</td>
            <td className="px-4 py-1">{format(supplier[field], precision)}</td>
            <td className={"px-4 py-1 " + (event.delta[field] ? "font-semibold" : muted)}>{signed(event.delta[field], precision)}
              {field === "rate" && event.delta.percent != null && <span className="ml-1 text-xs">({signed(event.delta.percent)}%)</span>}</td>
            <td className="px-4 py-1">{readOnly ? format(line[field], precision) : <div className="flex justify-end gap-2">
              <select aria-label={title + " " + labels[field] + " source"} className={inputClass + " !w-28 !py-1"} value={from}
                onChange={e => {
                  const source = e.target.value;
                  change(editValue(line, field, event[source]?.[field] ?? line[field], source));
                }}>
                <option value="supplier" disabled={!hasNumber(supplier[field])}>Invoice</option>
                <option value="baseline" disabled={!hasNumber(baseline[field])}>Schedule</option>
                <option value="custom">Custom</option>
                {field === "contribution" && <option value="auto">Rate × usage</option>}
              </select>
              <input aria-label={title + " final " + field} className={inputClass + " !w-36 !py-1 text-right"} type="number"
                min="0" step="any" value={line[field] ?? ""} onChange={e => change(editValue(line, field, e.target.value))} />
            </div>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <div className={muted + " flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-200 px-4 py-2 dark:border-slate-700"}>
      <span>Invoice arithmetic difference <b>{arithmetic.difference == null ? "Unverified" : signed(arithmetic.difference) + " " + line.ccy}</b></span>
      <span>Final − schedule <b>{signed(delta(line.contribution, baseline.contribution))} {line.ccy}</b></span>
      {incomplete && <span>Schedule comparison incomplete</span>}
      {printedUnit && printedUnit.toUpperCase() !== line.driver && <span>Invoice unit {printedUnit} → {line.driver}</span>}
      {previous && <span>Last applied {format(previous.rate)} × {format(previous.utilisation, 6)} · {format(previous.contribution)} {previous.ccy}</span>}
    </div>
    {line.override && <p className="px-4 pb-2">Contribution fixed. Select Rate × usage to resume automatic calculation.</p>}
    {mismatch !== 0 && mismatch != null && <p role="status" className={warning + " px-4 py-2"}>Final arithmetic warning · Rate × utilisation is {format(product(line))} {line.ccy}. Confirmed amount differs by {signed(mismatch)} {line.ccy}.</p>}
    {!validLine(line) && <p role="alert" className="px-4 py-2 text-rose-600">Enter non-negative final values. Use at most two decimal places for the contribution.</p>}
  </article>;
}
EventPanel.propTypes = { line: PropTypes.object.isRequired, event: PropTypes.object.isRequired, previous: PropTypes.object,
  change: PropTypes.func, remove: PropTypes.func, edit: PropTypes.func, readOnly: PropTypes.bool };

export default function InvoiceReview({ draft, review, lines, regn, msn, period, change, remove, edit, add, readOnly = false }) {
  const { total, invoiceNumber, invoiceDate } = draft.candidates;
  const { document, events, previousLines, postingDate } = review;
  const { arithmetic, errors, differences, incomplete, unselected, amounts } = useMemo(() => summary(lines, review), [lines, review]);
  const unknown = arithmetic.filter(row => row.difference == null);
  const count = errors.length + Number(Boolean(document.difference));
  const invoiceAlert = count || unknown.length || document.difference == null;
  const scheduleAlert = differences.length || incomplete.length;
  const [page, setPage] = useState(0);
  const pageSize = 10;
  const lastPage = Math.ceil(lines.length / pageSize) - 1;
  const start = Math.min(page, lastPage) * pageSize;
  return <section className="space-y-3 text-sm tabular-nums">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-lg font-semibold">{readOnly ? "Applied invoice" : "Review invoice"} {invoiceNumber || "· number unavailable"} · {regn} · MSN {msn}</h3>
      <span>Invoice date {invoiceDate || "unavailable"} · Utilisation {period} → Schedule {postingDate}</span>
    </div>
    <div className={card + " overflow-hidden"}>
      <div role="status" className="flex flex-wrap">
        <div className={"flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 " + (invoiceAlert ? warning : success)}>
        {invoiceAlert ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
        <b>Invoice arithmetic · {count} {count === 1 ? "discrepancy" : "discrepancies"}</b>
        <span>Lines · {errors.length ? errors.length + " incorrect" : unknown.length ? "Unverified" : "Verified"}</span>
        <span>{document.difference == null ? "Unable to fully verify invoice total" : document.difference
          ? "Grand total difference " + signed(document.difference) + " " + total.currency : "Grand total verified"}</span>
        </div>
        <div className={"flex items-center gap-2 px-4 py-2 " + (scheduleAlert ? warning : success)}>
          {scheduleAlert ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <b>Schedule differences · {differences.length} of {lines.length} events{incomplete.length > 0 && " · " + incomplete.length + " incomplete"}</b>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 px-4 py-2">
        <span>PDF total <b>{format(total?.amount)} {total?.currency}</b></span>
        <span>Extracted lines <b>{document.lines.length}</b> · {format(document.calculated)} {total?.currency}</span>
        <span>Selected <b>{lines.length} of {lines.length + unselected.length}</b> · Unselected {unselected.length}</span>
        <span>Previously applied {previousLines.length}</span>
      </div>
      {[...errors, ...unknown].map((row, i) => <p key={i} className={warning + " px-4 py-1"}>
        {row.event || "Invoice line"} · {row.difference == null ? "Arithmetic unverified. Check missing invoice values."
          : `Invoice arithmetic discrepancy · Printed ${format(row.amount)}, rate × utilisation ${format(row.expected)}, difference ${signed(row.difference)} ${row.currency}`}
      </p>)}
      {amounts.map(row => <dl key={row.currency} className="grid grid-cols-2 gap-2 border-t border-slate-200 px-4 py-2 sm:grid-cols-3 lg:grid-cols-6 dark:border-slate-700">
        {[["Selected invoice", row.invoice], ["Unselected amount", row.outside], ["Calculated schedule", row.schedule],
          ["Invoice − schedule", row.variance, true], ["Final accepted", row.accepted], ["Final − schedule", row.net, true]].map(([label, amount, sign]) =>
          <div key={label}><dt className={muted}>{label}</dt><dd className="break-words font-semibold">{format(amount, 2, sign)} {row.currency || "CCY unknown"}</dd></div>)}
      </dl>)}
      {unselected.length > 0 && <details className="px-4 pb-2"><summary className="cursor-pointer">Unselected invoice lines ({unselected.length})</summary>
        {unselected.map(row => <div key={row.index}>{row.event} · {format(row.amount)} {row.currency}</div>)}</details>}
      {previousLines.length > 0 && <div className={warning + " px-4 py-2"}>{readOnly ? "Replaced" : "Applying replaces"} the previous aircraft/month invoice. Omitted accounts return to generated values.
        {previousLines.map(row => <span className="ml-3 inline-block" key={row.mrAccId}>{row.schMxEvent} · MR {row.mrAccId} · {format(row.contribution)} {row.ccy}</span>)}</div>}
    </div>
    {!readOnly && <div className="flex flex-wrap items-center justify-between gap-2"><span>Only selected events will be applied. Review differences before proceeding.</span>
      <button className={action} onClick={add}>Add another event</button></div>}
    {lastPage > 0 && <nav aria-label="Review events" className="flex items-center gap-3">
      <button className={action} disabled={!start} onClick={() => setPage(start / pageSize - 1)}>Previous events</button>
      Events {start + 1}–{Math.min(start + pageSize, lines.length)} of {lines.length}
      <button className={action} disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next events</button>
    </nav>}
    {lines.slice(start, start + pageSize).map((line, offset) => {
      const index = start + offset;
      return <EventPanel key={line.mrAccId} line={line} event={events[index]} readOnly={readOnly}
      previous={previousLines.find(row => row.mrAccId === line.mrAccId)}
      change={next => change(index, next)} remove={() => remove(index)} edit={() => edit(index)} />;
    })}
  </section>;
}
InvoiceReview.propTypes = { draft: PropTypes.object.isRequired, review: PropTypes.object.isRequired, lines: PropTypes.array.isRequired,
  regn: PropTypes.string, msn: PropTypes.string, period: PropTypes.string, change: PropTypes.func, remove: PropTypes.func,
  edit: PropTypes.func, add: PropTypes.func, readOnly: PropTypes.bool };
