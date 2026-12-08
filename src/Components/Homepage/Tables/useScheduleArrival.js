import { useEffect, useState } from "react";
import api from "../../../apiConfig";

export function useScheduleArrival({ depStn, arrStn, std, bt, effFromDt, effToDt, dow, rotation }, enabled = true) {
  const ready = enabled && Boolean(depStn && arrStn && std && bt && effFromDt);
  const key = ready ? JSON.stringify({
    depStn, arrStn, std, bt, effFromDt, effToDt: effToDt || effFromDt,
    dow: effToDt && dow ? dow : "1234567",
    ...rotation,
  }) : "";
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.post("/schedule/preview", JSON.parse(key), { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ key, value: data, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ key, error: error.response?.data?.message || "Unable to calculate STA. Try again." });
        }
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  const current = key && result?.key === key ? result : null;
  return { value: current?.value, error: current?.error, pending: Boolean(key && !current) };
}

export function arrivalMismatch(value, preview) {
  return Boolean(value && preview && value.padStart(5, "0") !== preview.sta);
}

export function arrivalDayLabel(offset) {
  if (!offset) return "";
  return ` (${offset > 0 ? "+" : ""}${offset} ${Math.abs(offset) === 1 ? "day" : "days"})`;
}
