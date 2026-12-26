import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import api from "../../../apiConfig";
import MaintenancePlanningModal from "./MaintenancePlanningModal";
import { inputClass, buttonClass } from "./maintenanceFormStyles";
import PropTypes from "prop-types";
import { invoiceLineFromCandidate, delta, product, validLine, editValue, chooseValues } from "./invoiceConfirmation";
import InvoiceReview from "./InvoiceReview";
const blank = () => ({ mrAccId: "", schMxEvent: "", sn: "", rate: "", utilisation: "", contribution: "" });
const norm = value => String(value || "").trim().toUpperCase();
export default function InvoiceUploadWizard({ settings, onClose, onSaved }) {
  const [step, setStep] = useState(0), [draft, setDraft] = useState(null), [busy, setBusy] = useState(false), [fleet, setFleet] = useState([]);
  const [period, setPeriod] = useState(""), [regn, setRegn] = useState(""), [msn, setMsn] = useState("");
  const [line, setLine] = useState(blank), [lines, setLines] = useState([]), [result, setResult] = useState(null);
  useEffect(() => { api.get("/fleet").then(response => setFleet((response.data.data || []).filter(row => row.category === "Aircraft"))).catch(() => setError("Fleet unavailable. Enter a registered aircraft manually.")); }, []);
  const available = useMemo(() => settings.filter(row => norm(row.acftRegn) === norm(regn)), [settings, regn]);
  const [review, setReview] = useState(null), [error, setError] = useState("");
  const applying = useRef(false);
  const content = useRef(null);
  useEffect(() => {
    content.current.parentElement.scrollTop = 0;
  }, [step, error]);
  const matches = available.filter(row => (line.mrAccId ? norm(row.mrAccId) === norm(line.mrAccId)
    : norm(row.schMxEvent) === norm(line.schMxEvent)) && (!line.sn || norm(row.sn) === norm(line.sn)));
  const selected = matches.length === 1 ? matches[0] : null;
  const valid = selected && validLine(line);
  const started = Boolean(line.editing || line.extracted || Object.keys(blank()).some(key => line[key] !== ""));
  const suggestion = (candidate, sourceIndex) => setLine({ ...invoiceLineFromCandidate(candidate, available), sourceIndex, editing: line.editing });
  const payload = rows => {
    const [year, month] = period.split("-").map(Number);
    return { draftId: draft.draftId, acftRegn: norm(regn), msn, month, year,
      lines: rows.map(({ mrAccId, schMxEvent, sn, ccy, driver, rate, utilisation, contribution, sourceIndex, manual }) =>
        ({ mrAccId, schMxEvent, sn, ccy, driver, rate, utilisation, contribution, sourceIndex, manual })) };
  };
  const upload = async file => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") || file.size > 10 * 1024 * 1024) return toast.error("Choose a PDF of at most 10 MB.");
    setBusy(true);
    try {
      const form = new FormData(); form.append("file", file);
      const response = await api.post("/maintenance-reserve/invoices/extract", form);
      setDraft(response.data); setPeriod(""); setRegn(""); setMsn(""); setLines([]); setLine(blank()); setReview(null); setError("");
      const { months, aircraft } = response.data.candidates;
      if (months.length === 1) setPeriod(`${months[0].year}-${String(months[0].month).padStart(2, "0")}`);
      if (aircraft.length === 1) { setRegn(aircraft[0].regn || ""); setMsn(String(aircraft[0].msn || "")); }
      setStep(1);
    } catch (error) { toast.error(error.response?.data?.message || "Could not extract invoice."); }
    finally { setBusy(false); }
  };

  const refresh = (rows, data) => {
    setReview(data);
    setLines(rows.map((row, index) => {
      const event = data.events[index];
      if (!row.sources || !Object.values(row.sources).includes("baseline")) return row;
      if (!row.override && Object.values(row.sources).every(source => source === "baseline")) return chooseValues(row, event, "baseline");
      return Object.entries(row.sources).reduce((next, [field, source]) =>
        source === "baseline" ? editValue(next, field, event.baseline[field], source) : next, row);
    }));
  };
  const preview = async rows => {
    setBusy(true); setError("");
    try {
      const response = await api.post("/maintenance-reserve/invoices/review", payload(rows));
      refresh(rows, response.data);
      setLine(blank()); setStep(4);
    } catch (err) { setError(err.response?.data?.message || "Could not load the schedule. Retry review."); }
    finally { setBusy(false); }
  };
  const addLine = nextStep => {
    if (!valid) return;
    const kept = lines.filter(row => row.mrAccId !== line.editing);
    if (kept.some(row => norm(row.mrAccId) === norm(selected.mrAccId))) return setError("This MR account is already in review. Edit its existing line.");
    const sourceIndexes = draft.candidates.lines.flatMap((candidate, index) =>
      candidate.mrAccId && norm(candidate.mrAccId) === norm(selected.mrAccId) ? [index] : []);
    if (!line.extracted && sourceIndexes.length > 1) return setError("Several printed lines match this account. Select the correct PDF line.");
    const sourceIndex = line.sourceIndex ?? sourceIndexes[0];
    const extracted = draft.candidates.lines[sourceIndex];
    const manual = extracted ? undefined : line.manual || { rate: line.rate, utilisation: line.utilisation, contribution: line.contribution };
    const sources = !line.extracted && extracted ? { rate: "custom", utilisation: "custom", contribution: "custom" } : line.sources;
    const next = { ...line, manual, sourceIndex, extracted, sources, editing: undefined, mrAccId: selected.mrAccId, schMxEvent: selected.schMxEvent,
      sn: selected.sn, ccy: selected.ccy, driver: selected.driver };
    const rows = line.editing ? lines.map(row => row.mrAccId === line.editing ? next : row) : [...lines, next];
    if (nextStep === 4) return preview(rows);
    setLines(rows); setLine(blank()); setError("");
  };
  const apply = async () => {
    if (applying.current) return;
    applying.current = true;
    setBusy(true); setError("");
    try {
      const response = await api.post("/maintenance-reserve/invoices/apply", { ...payload(lines), reviewVersion: review.version });
      setResult(response.data); onSaved(response.data.schedule); setStep(5);
      if (response.data.warning) toast.warning(response.data.warning); else toast.success("Invoice applied and reconciled.");
    } catch (err) {
      if (err.response?.data?.review) refresh(lines, err.response.data.review);
      setError(err.response?.data?.message || "Could not apply invoice. Check the schedule and retry.");
    } finally { applying.current = false; setBusy(false); }
  };
  const change = (index, next) => setLines(rows => rows.map((row, i) => i === index ? next : row));
  const remove = index => {
    const remaining = lines.filter((_, i) => i !== index);
    if (remaining.length) return preview(remaining);
    setLines([]); setReview(null); setLine(blank()); setStep(3); setError("");
  };
  const go = next => { setError(""); setStep(next); };
  const reviewProps = { draft, review, lines, regn, msn, period };
  return <MaintenancePlanningModal title="Maintenance Reserve invoice" onClose={() => { if (!busy) onClose(); }} footer={<>
    {step > 0 && step < 5 && <button className={buttonClass} disabled={busy} onClick={() => go(step - 1)}>Back</button>}
    <button className={buttonClass} disabled={busy} onClick={onClose}>{step === 5 ? "Close" : "Cancel"}</button>
    {step === 1 && <button className={buttonClass} disabled={!/^\d{4}-\d{2}$/.test(period)} onClick={() => go(2)}>Confirm month</button>}
    {step === 2 && <button className={buttonClass} disabled={!regn.trim() || !msn.trim()} onClick={() => {
      if (lines.some(row => !available.some(setting => setting.mrAccId === row.mrAccId))) { setLines([]); setLine(blank()); }
      go(3);
    }}>Confirm aircraft</button>}
    {step === 3 && <>
      <button className={buttonClass} disabled={busy || !valid} onClick={() => addLine(3)}>Add another event</button>
      <button className={buttonClass} disabled={busy || (!valid && (started || !lines.length))}
        onClick={() => valid ? addLine(4) : preview(lines)}>{busy ? "Comparing…" : "Review"}</button>
    </>}
    {step === 4 && <button className={buttonClass + " bg-emerald-700 text-white hover:!bg-emerald-800"}
      disabled={busy || !lines.length || !lines.every(validLine) || review.events.some(event => event.problem)}
      onClick={apply}>{busy ? applying.current ? "Applying…" : "Comparing…" : "Apply invoice"}</button>}
  </>}>
    {error && <p role="alert" className="sticky top-0 z-10 mb-2 rounded bg-rose-50 p-2 text-sm text-rose-900">{error}</p>}
    <fieldset ref={content} disabled={busy} className="min-w-0">
    <ol className="mb-3 flex flex-wrap gap-3 text-sm text-slate-500">{["Upload PDF", "Utilisation month", "Aircraft", "Maintenance events", "Review", "Reconciliation"].map((label, index) => <li key={label} className={index === step ? "font-bold text-indigo-600 dark:text-indigo-300" : ""}>{index + 1}. {label}</li>)}</ol>
    {step === 0 && <div className="max-w-xl space-y-4 rounded-xl border border-dashed border-slate-300 p-8"><h3 className="font-semibold">Upload an MR invoice</h3><p className="text-sm text-slate-500">PDF, up to 10 MB. Confirm every value before applying. Scanned PDFs can be entered manually.</p><input aria-label="Invoice PDF" type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => upload(event.target.files[0])} />{busy && <p>Reading invoice…</p>}</div>}
    {step === 1 && <div className="max-w-xl space-y-5"><h3 className="text-lg font-semibold">Confirm the month and year of utilisation</h3><div className="flex flex-wrap gap-2">{draft.candidates.months.map(candidate => <button className={buttonClass} key={`${candidate.year}-${candidate.month}`} onClick={() => setPeriod(`${candidate.year}-${String(candidate.month).padStart(2, "0")}`)}>{candidate.month}/{candidate.year}</button>)}</div><label className="block">Utilisation month<input className={inputClass} type="month" value={period} onChange={event => setPeriod(event.target.value)} /></label>{!draft.textPreview.trim() && <p className="text-sm text-amber-700">No text suggestions were found. Enter the confirmed values manually.</p>}</div>}
    {step === 2 && <div className="max-w-xl space-y-4"><h3 className="text-lg font-semibold">Confirm the leased aircraft</h3><div className="flex flex-wrap gap-2">{draft.candidates.aircraft.map((candidate, index) => <button className={buttonClass} key={index} onClick={() => { setRegn(candidate.regn || ""); setMsn(String(candidate.msn || "")); }}>{candidate.regn} · MSN {candidate.msn}</button>)}</div><select className={inputClass} aria-label="Select Fleet aircraft" value={regn} onChange={event => { const row = fleet.find(item => item.regn === event.target.value); setRegn(event.target.value); setMsn(row?.sn || ""); }}><option value="">Select from Fleet or type below</option>{fleet.map(row => <option key={row._id} value={row.regn}>{row.regn} · MSN {row.sn}</option>)}</select><label className="block">ACFT Regn<input className={inputClass} value={regn} onChange={event => setRegn(event.target.value)} /></label><label className="block">MSN<input className={inputClass} value={msn} onChange={event => setMsn(event.target.value)} /></label></div>}
    {step === 3 && <div className="space-y-5"><h3 className="text-lg font-semibold">Confirm a maintenance event for {regn}</h3><div className="flex flex-wrap gap-2">{draft.candidates.lines.map((candidate, index) => <button className={`${buttonClass} max-w-sm text-left`} title={candidate.description} key={index} disabled={lines.some(row => row.sourceIndex === index && row.mrAccId !== line.editing)} onClick={() => suggestion(candidate, index)}><span className="block font-medium">{candidate.description}</span>{candidate.rate != null && <span className="block text-xs">Rate {candidate.rate} {candidate.currency} · {candidate.utilisation} {draft.candidates.printedUnits?.[index] || candidate.utilisationMetric} · Amount {candidate.amount} {candidate.currency}</span>}</button>)}</div><button className={buttonClass} onClick={() => setLine(blank())}>Clear event</button>
      {line.extracted && <p>Original invoice · {line.extracted.description} · {line.extracted.rate ?? "—"} × {line.extracted.utilisation ?? "—"} · {line.extracted.amount ?? "—"} {line.extracted.currency}</p>}
      <div className="grid max-w-4xl gap-4 md:grid-cols-2">
      <label>MR setting<select className={inputClass} value={line.mrAccId} onChange={event => { const row = available.find(item => item.mrAccId === event.target.value); setLine({ ...line, mrAccId: event.target.value, schMxEvent: row?.schMxEvent || "", sn: row?.sn || "" }); }}><option value="">Select an event/account</option>{available.map(row => <option key={row.mrAccId} value={row.mrAccId}>{row.schMxEvent} · {row.sn} · {row.mrAccId}</option>)}</select></label>
      <label>Maintenance event<input className={inputClass} value={line.schMxEvent} onChange={event => setLine({ ...line, mrAccId: "", schMxEvent: event.target.value })} /></label>
      <label>Serial number<input className={inputClass} value={line.sn} onChange={event => setLine({ ...line, mrAccId: "", sn: event.target.value })} /></label>
      <label>MR rate ({selected?.ccy || "setting currency"})<input className={inputClass} type="number" min="0" step="any" value={line.rate} onChange={event => setLine(editValue(line, "rate", event.target.value))} /></label>
      <label>Utilisation ({selected?.driver || "setting driver"})<input className={inputClass} type="number" min="0" step="any" value={line.utilisation} onChange={event => setLine(editValue(line, "utilisation", event.target.value))} /></label>
      <label>Confirmed contribution ({selected?.ccy || "setting currency"})<input className={inputClass} type="number" min="0" step="0.01" value={line.contribution} onChange={event => setLine(editValue(line, "contribution", event.target.value))} /></label>
    </div>{!selected && <p role="alert" className="text-sm text-rose-600">Select an MR setting matching this aircraft, event and SN. Ambiguous matches cannot be applied.</p>}{valid && <p className="text-sm text-slate-500">Confirmed amount minus rate × utilisation · {delta(line.contribution, product(line)).toFixed(2)} {selected.ccy}. {line.override && "Contribution fixed."}</p>}<p className="text-sm">{lines.length} event(s) added to review.</p></div>}
    {step === 3 && selected && !valid && <p className="mt-2 text-sm text-amber-700">Complete all three non-negative fields. Enter the contribution to at most two decimal places.</p>}
    {step === 3 && lines.map((row, i) => <button className={buttonClass + " mr-2 mt-3"} key={row.mrAccId}
      onClick={() => setLine({ ...row, editing: row.mrAccId })}>Edit {i + 1}. {row.schMxEvent} · MR {row.mrAccId}</button>)}
    {step === 4 && <InvoiceReview {...reviewProps} change={change} remove={remove}
      edit={i => { setLine({ ...lines[i], editing: lines[i].mrAccId }); go(3); }}
      add={() => { setLine(blank()); go(3); }} />}
    {step === 5 && <div className="space-y-4"><h3 className={`text-xl font-semibold ${result.status === "Reconciled" ? "text-emerald-600" : "text-amber-600"}`}>Applied schedule vs Invoiced Master Table · {result.status}</h3>{result.warning && <p role="alert" className="text-amber-700">{result.warning}</p>}<table className="w-full text-sm"><thead><tr>{["Check", "CCY", "Schedule total", "Invoiced flights", "Schedule − Master", "Result", "Details"].map(label => <th className="border-b p-3 text-left" key={label}>{label}</th>)}</tr></thead><tbody>{result.checks.map((check, index) => <tr key={index}>{[check.type, check.currency, ...[check.scheduleTotal, check.masterTotal, check.diff].map((value, i) => value == null ? "Unavailable" : value.toLocaleString("en-US", { minimumFractionDigits: 2, signDisplay: i === 2 ? "exceptZero" : "auto" })), check.ok ? "Reconciled" : "Unreconciled", check.reason].map((value, col) => <td className="border-b p-3" key={col}>{value}</td>)}</tr>)}</tbody></table><p className="text-sm text-slate-500">Planned and Actual MR values are unchanged. Schedule rows are locked until an invoice for the same aircraft/month is applied again.</p>
      <InvoiceReview {...reviewProps} readOnly />
    </div>}
    </fieldset>
  </MaintenancePlanningModal>;
}
InvoiceUploadWizard.propTypes = { settings: PropTypes.arrayOf(PropTypes.shape({ mrAccId: PropTypes.string, schMxEvent: PropTypes.string, acftRegn: PropTypes.string, sn: PropTypes.string })).isRequired,
  onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };
