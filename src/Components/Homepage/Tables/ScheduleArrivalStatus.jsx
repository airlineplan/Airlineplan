import PropTypes from "prop-types";
import { arrivalDayLabel, arrivalMismatch } from "./useScheduleArrival";

export function ScheduleArrivalStatus({ preview, manual, saved, onUseCalculated }) {
  const { value, pending, error } = preview;
  if (error) return <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>;
  if (pending) return <p role="status" className="mt-1 text-xs text-slate-500">Calculating STA…</p>;
  if (!value) return null;

  const mismatch = arrivalMismatch(manual, value);
  return (
    <div className="mt-1 space-y-1 text-xs text-slate-600 dark:text-slate-300" aria-live="polite">
      <p>Calculated STA {value.sta}{arrivalDayLabel(value.arrivalDayOffset)} on {value.operatingDate}.</p>
      {value.varies && <p>Arrival time or date offset varies across the operating dates.</p>}
      {saved && saved !== value.sta && <p>Previously saved STA {saved}.</p>}
      {mismatch && (
        <p className="text-red-600 dark:text-red-400">
          Enter the calculated STA to match the route and block duration.{" "}
          <button type="button" className="underline" onClick={onUseCalculated}>Use calculated STA</button>
        </p>
      )}
    </div>
  );
}

ScheduleArrivalStatus.propTypes = {
  preview: PropTypes.shape({
    value: PropTypes.shape({
      sta: PropTypes.string,
      arrivalDayOffset: PropTypes.number,
      operatingDate: PropTypes.string,
      varies: PropTypes.bool,
    }),
    pending: PropTypes.bool,
    error: PropTypes.string,
  }).isRequired,
  manual: PropTypes.string,
  saved: PropTypes.string,
  onUseCalculated: PropTypes.func.isRequired,
};
