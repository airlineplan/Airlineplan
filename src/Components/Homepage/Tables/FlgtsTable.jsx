import React, { useState, useEffect, useMemo, useCallback } from "react";
import api from "../../../apiConfig";
import FlightCategorySelect from "./FlightCategorySelect";
import ActualsUploadButton from "./ActualsUploadButton";
import { FLIGHT_COST_COLUMNS } from "./flightCostColumns";
import moment from "moment";
import debounce from "lodash.debounce";
import { motion, AnimatePresence } from "framer-motion";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  Download, ArrowUp, ArrowDown, Search,
  ChevronLeft, ChevronRight, Loader2
} from "lucide-react";

// --- UTILITIES ---
function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// --- CONFIGURATION ---
// Notice the added `id` fields to guarantee unique React Keys, 
// and `formatAsTime` added to the FT column.
const COLUMNS_CONFIG = [
  { id: 'category', key: 'category', label: 'Category', minWidth: '110px', filterable: false },
  { id: 'date', key: 'date', label: 'Date', minWidth: '100px', isDate: true },
  { id: 'day', key: 'day', label: 'Day', minWidth: '80px' },
  { id: 'flight', key: 'flight', label: 'Flight #', minWidth: '100px' },
  { id: 'depStn', key: 'depStn', label: 'Dep Stn', minWidth: '80px' },
  { id: 'std', key: 'std', label: 'STD (LT)', minWidth: '80px' },
  { id: 'bt', key: 'bt', label: 'BT', minWidth: '80px' },
  { id: 'ft', key: 'ft', label: 'FT', minWidth: '80px', formatAsTime: true, masterOnly: true }, // FT configuration
  { id: 'sta', key: 'sta', label: 'STA (LT)', minWidth: '80px' },
  { id: 'arrStn', key: 'arrStn', label: 'Arr Stn', minWidth: '80px' },
  { id: 'sector', key: 'sector', label: 'Sector', minWidth: '100px', masterOnly: true },
  { id: 'acftType', key: 'acftType', label: 'ACFT', minWidth: '90px', masterOnly: true },
  { id: 'bh', key: 'bh', label: 'BH', minWidth: '80px', masterOnly: true, isFloat: true },
  { id: 'fh', key: 'fh', label: 'FH', minWidth: '80px', masterOnly: true, isFloat: true }, // FH configuration
  { id: 'variant', key: 'variant', label: 'Variant', minWidth: '100px' },
  { id: 'seats', key: 'seats', label: 'Seats', minWidth: '80px', masterOnly: true },
  { id: 'CargoCapT', key: 'CargoCapT', label: 'Cargo Cap', minWidth: '100px', masterOnly: true, isFloat: true },
  { id: 'dist', key: 'dist', label: 'Dist', minWidth: '80px', masterOnly: true },
  { id: 'pax', key: 'pax', label: 'Pax', minWidth: '80px', masterOnly: true, isInt: true },
  { id: 'CargoT', key: 'CargoT', label: 'Cargo T', minWidth: '100px', masterOnly: true, isFloat: true },
  { id: 'ask', key: 'ask', label: 'ASK', minWidth: '90px', masterOnly: true, isInt: true },
  { id: 'rsk', key: 'rsk', label: 'RSK', minWidth: '90px', masterOnly: true, isInt: true },
  { id: 'cargoAtk', key: 'cargoAtk', label: 'Cargo ATK', minWidth: '100px', masterOnly: true, isFloat: true },
  { id: 'cargoRtk', key: 'cargoRtk', label: 'Cargo RTK', minWidth: '100px', masterOnly: true, isFloat: true },
  { id: 'importWarnings', key: 'importWarnings', label: 'Data warnings', minWidth: '240px', masterOnly: true, filterable: false },
  { id: 'engineFuelConsumption', key: 'engineFuelConsumption', label: 'Engine fuel consumption', minWidth: '150px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'engineFuelCost', key: 'engineFuelCost', label: 'Engine fuel cost', minWidth: '130px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'engineFuelCostCCY', key: 'engineFuelCostCCY', label: 'Engine fuel CCY', minWidth: '120px', masterOnly: true, filterable: false },
  { id: 'engineFuelCostRCCY', key: 'engineFuelCostRCCY', label: 'Engine fuel RCCY', minWidth: '130px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'maintenanceReserveContribution', key: 'maintenanceReserveContribution', label: 'MR contribution', minWidth: '145px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'maintenanceReserveContributionCCY', key: 'maintenanceReserveContributionCCY', label: 'MR contribution CCY', minWidth: '145px', masterOnly: true, filterable: false },
  { id: 'maintenanceReserveContributionRCCY', key: 'maintenanceReserveContributionRCCY', label: 'MR contribution RCCY', minWidth: '150px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'transitMaintenance', key: 'transitMaintenance', label: 'Transit maintenance', minWidth: '140px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'transitMaintenanceCCY', key: 'transitMaintenanceCCY', label: 'Transit maintenance CCY', minWidth: '160px', masterOnly: true, filterable: false },
  { id: 'transitMaintenanceRCCY', key: 'transitMaintenanceRCCY', label: 'Transit maintenance RCCY', minWidth: '165px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'otherMaintenance', key: 'otherMaintenance', label: 'Other maintenance', minWidth: '150px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'otherMaintenanceCCY', key: 'otherMaintenanceCCY', label: 'Other maintenance CCY', minWidth: '150px', masterOnly: true, filterable: false },
  { id: 'otherMaintenanceRCCY', key: 'otherMaintenanceRCCY', label: 'Other maintenance RCCY', minWidth: '155px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'navigation', key: 'navigation', label: 'Navigation', minWidth: '120px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'navigationCCY', key: 'navigationCCY', label: 'Navigation CCY', minWidth: '120px', masterOnly: true, filterable: false },
  { id: 'navigationRCCY', key: 'navigationRCCY', label: 'Navigation RCCY', minWidth: '130px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'airport', key: 'airport', label: 'Airport', minWidth: '110px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'airportCCY', key: 'airportCCY', label: 'Airport CCY', minWidth: '110px', masterOnly: true, filterable: false },
  { id: 'airportRCCY', key: 'airportRCCY', label: 'Airport RCCY', minWidth: '120px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'otherDoc', key: 'otherDoc', label: 'Other DOC', minWidth: '120px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'otherDocCCY', key: 'otherDocCCY', label: 'Other DOC CCY', minWidth: '120px', masterOnly: true, filterable: false },
  { id: 'otherDocRCCY', key: 'otherDocRCCY', label: 'Other DOC RCCY', minWidth: '130px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'crewAllowances', key: 'crewAllowances', label: 'Crew Allowances', minWidth: '130px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'crewAllowancesCCY', key: 'crewAllowancesCCY', label: 'Crew Allowances CCY', minWidth: '150px', masterOnly: true, filterable: false },
  { id: 'crewAllowancesRCCY', key: 'crewAllowancesRCCY', label: 'Crew Allowances RCCY', minWidth: '155px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'layoverCost', key: 'layoverCost', label: 'Layover cost', minWidth: '110px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'layoverCostCCY', key: 'layoverCostCCY', label: 'Layover CCY', minWidth: '110px', masterOnly: true, filterable: false },
  { id: 'layoverCostRCCY', key: 'layoverCostRCCY', label: 'Layover RCCY', minWidth: '120px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'crewPositioningCost', key: 'crewPositioningCost', label: 'Crew positioning cost', minWidth: '155px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'crewPositioningCostCCY', key: 'crewPositioningCostCCY', label: 'Crew positioning CCY', minWidth: '155px', masterOnly: true, filterable: false },
  { id: 'crewPositioningCostRCCY', key: 'crewPositioningCostRCCY', label: 'Crew positioning RCCY', minWidth: '160px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'apuFuelCost', key: 'apuFuelCost', label: 'APU fuel cost', minWidth: '130px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'apuFuelCostCCY', key: 'apuFuelCostCCY', label: 'APU fuel CCY', minWidth: '120px', masterOnly: true, filterable: false },
  { id: 'apuFuelCostRCCY', key: 'apuFuelCostRCCY', label: 'APU fuel RCCY', minWidth: '130px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'mrMonthly', key: 'mrMonthly', label: 'MR monthly', minWidth: '120px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'mrMonthlyCCY', key: 'mrMonthlyCCY', label: 'MR monthly CCY', minWidth: '130px', masterOnly: true, filterable: false },
  { id: 'mrMonthlyRCCY', key: 'mrMonthlyRCCY', label: 'MR monthly RCCY', minWidth: '135px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'qualifyingSchMxEvents', key: 'qualifyingSchMxEvents', label: 'Qualifying Sch Mx', minWidth: '155px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'qualifyingSchMxEventsCCY', key: 'qualifyingSchMxEventsCCY', label: 'Qualifying Sch Mx CCY', minWidth: '165px', masterOnly: true, filterable: false },
  { id: 'qualifyingSchMxEventsRCCY', key: 'qualifyingSchMxEventsRCCY', label: 'Qualifying Sch Mx RCCY', minWidth: '170px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'otherMxExpenses', key: 'otherMxExpenses', label: 'Other Mx expenses', minWidth: '150px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'otherMxExpensesCCY', key: 'otherMxExpensesCCY', label: 'Other Mx expenses CCY', minWidth: '160px', masterOnly: true, filterable: false },
  { id: 'otherMxExpensesRCCY', key: 'otherMxExpensesRCCY', label: 'Other Mx expenses RCCY', minWidth: '165px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'rotableChanges', key: 'rotableChanges', label: 'Rotable changes', minWidth: '130px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'rotableChangesCCY', key: 'rotableChangesCCY', label: 'Rotable changes CCY', minWidth: '145px', masterOnly: true, filterable: false },
  { id: 'rotableChangesRCCY', key: 'rotableChangesRCCY', label: 'Rotable changes RCCY', minWidth: '150px', masterOnly: true, isFloat: true, filterable: false },
  { id: 'domIntl', key: 'domIntl', label: 'Dom/Intl', minWidth: '90px', masterOnly: true },
  { id: 'userTag1', key: 'userTag1', label: 'User Tag 1', minWidth: '120px', masterOnly: true },
  { id: 'userTag2', key: 'userTag2', label: 'User Tag 2', minWidth: '120px', masterOnly: true },
  { id: 'remarks1', key: 'remarks1', label: 'Remarks 1', minWidth: '150px', masterOnly: true },
  { id: 'remarks2', key: 'remarks2', label: 'Remarks 2', minWidth: '150px', masterOnly: true },
  { id: 'rotationNumber', key: 'rotationNumber', label: 'Rotation #', minWidth: '100px', masterOnly: true },
];

const COST_COLUMN_KEYS = new Set([
  'engineFuelConsumption',
  'engineFuelCost',
  'engineFuelCostCCY',
  'engineFuelCostRCCY',
  'maintenanceReserveContribution',
  'maintenanceReserveContributionCCY',
  'maintenanceReserveContributionRCCY',
  'mrContribution',
  'mrContributionCCY',
  'mrContributionRCCY',
  'transitMaintenance',
  'transitMaintenanceCCY',
  'transitMaintenanceRCCY',
  'otherMaintenance',
  'otherMaintenanceCCY',
  'otherMaintenanceRCCY',
  'navigation',
  'navigationCCY',
  'navigationRCCY',
  'airport',
  'airportCCY',
  'airportRCCY',
  'otherDoc',
  'otherDocCCY',
  'otherDocRCCY',
  'crewAllowances',
  'crewAllowancesCCY',
  'crewAllowancesRCCY',
  'layoverCost',
  'layoverCostCCY',
  'layoverCostRCCY',
  'crewPositioningCost',
  'crewPositioningCostCCY',
  'crewPositioningCostRCCY',
  'apuFuelCost',
  'apuFuelCostCCY',
  'apuFuelCostRCCY',
  'mrMonthly',
  'mrMonthlyCCY',
  'mrMonthlyRCCY',
  'qualifyingSchMxEvents',
  'qualifyingSchMxEventsCCY',
  'qualifyingSchMxEventsRCCY',
  'otherMxExpenses',
  'otherMxExpensesCCY',
  'otherMxExpensesRCCY',
  'rotableChanges',
  'rotableChangesCCY',
  'rotableChangesRCCY',
]);

// --- COMPONENTS ---
const TableInput = ({ name, value, onChange, placeholder }) => (
  <div className="relative group mt-1">
    <input
      type="text"
      name={name}
      value={value || ""}
      onChange={onChange}
      placeholder={placeholder}
      className="w-full h-8 px-2.5 py-1 text-sm bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 outline-none text-slate-700 dark:text-slate-300 placeholder:text-slate-400 transition-all"
    />
    <Search size={10} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
  </div>
);

const FlgtsTable = ({ isMaster = true, showCostColumns = true }) => {
  const [flgtsTableData, setFlgtsTableData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 10;
  const [totalFlights, setTotalFlights] = useState(0);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "Up" });
  const [filters, setFilters] = useState({ category: "Planned" });

  const visibleColumns = useMemo(() => {
    const columns = [...COLUMNS_CONFIG, ...FLIGHT_COST_COLUMNS.filter(column => !COLUMNS_CONFIG.some(existing => existing.key === column.key))];
    return columns.filter(col => isMaster || !col.masterOnly)
      .filter(col => showCostColumns || !(COST_COLUMN_KEYS.has(col.key) || FLIGHT_COST_COLUMNS.some(column => column.key === col.key)))
      .map(col => filters.category === "Actual" || filters.category === "Invoiced"
        ? { ...col, label: col.key === "std" ? "ATD (LT)" : col.key === "sta" ? "ATA (LT)" : col.label } : col);
  }, [isMaster, showCostColumns, filters.category]);

  const fetchFlights = useCallback(async (page, limit, currentFilters) => {
    setLoading(true);
    try {
      const accessToken = localStorage.getItem("accessToken");
      if (!accessToken) throw new Error("No access token");

      const activeFilters = Object.fromEntries(
        Object.entries(currentFilters).filter(([_, v]) => v !== "")
      );
      const requestBody = { ...activeFilters, page, limit };

      const response = await api.post(
        "/searchflights",
        requestBody
      );

      setFlgtsTableData(response.data.data || []);
      setTotalFlights(response.data.total || 0);
    } catch (error) {
      console.error("Error fetching flights:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchResults = useMemo(
    () => debounce((page, limit, currentFilters) => fetchFlights(page, limit, currentFilters), 500),
    [fetchFlights]
  );

  useEffect(() => {
    fetchResults(currentPage, rowsPerPage, filters);
    return () => fetchResults.cancel();
  }, [currentPage, filters, fetchResults]);

  useEffect(() => {
    const onAssignmentsUpdated = () => {
      fetchFlights(currentPage, rowsPerPage, filters);
    };

    window.addEventListener("assignments:updated", onAssignmentsUpdated);
    return () => window.removeEventListener("assignments:updated", onAssignmentsUpdated);
  }, [currentPage, rowsPerPage, filters, fetchFlights]);

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters(prev => ({ ...prev, [name]: value }));
    setCurrentPage(1);
  };

  const handleSort = (key) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === "Up" ? "Down" : "Up"
    }));
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const response = await api.get("/downloadFLGTs", {
          params: { category: filters.category },
        responseType: "blob"
      });

      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `FLGTs_${filters.category || "Planned"}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error("Download failed", error);
    } finally {
      setDownloading(false);
    }
  };

  const sortedData = useMemo(() => {
    if (!sortConfig.key) return flgtsTableData;
    return [...flgtsTableData].sort((a, b) => {
      let colA = a[sortConfig.key];
      let colB = b[sortConfig.key];

      if (sortConfig.key === 'acftType') {
        colA = a.aircraft?.registration || a.acftType;
        colB = b.aircraft?.registration || b.acftType;
      }

      if (colA === null || colA === undefined) colA = "";
      if (colB === null || colB === undefined) colB = "";

      // Fix: Handle Number Sorting Properly
      if (typeof colA === 'number' && typeof colB === 'number') {
        return sortConfig.direction === "Up" ? colA - colB : colB - colA;
      }

      // Fallback for strings
      if (sortConfig.direction === "Up") {
        return String(colA).localeCompare(String(colB));
      } else {
        return String(colB).localeCompare(String(colA));
      }
    });
  }, [flgtsTableData, sortConfig]);

  const renderCell = (row, col) => {
    let val = row[col.key];
    if (col.key === 'importWarnings') return (val || []).join('; ');

    if (col.key === 'acftType') {
      val = row.aircraft?.registration || row.acftType;
    }

    // Ignore empty/null cells
    if (val === undefined || val === null || val === "") return "";

    if (col.isDate) return moment(val).format("DD-MMM-YY");

    // Fix: Convert decimal hours (e.g. 1.5) to HH:MM (e.g. 1:30) for FT
    if (col.formatAsTime) {
      if (typeof val === "string" && /^\d{1,2}:\d{2}$/.test(val.trim())) return val;
      const floatVal = parseFloat(val);
      if (isNaN(floatVal)) return val;

      let hours = Math.trunc(floatVal);
      let mins = Math.round((floatVal - hours) * 60);

      // Handle edge case where rounding pushes minutes to 60
      if (mins === 60) {
        hours += 1;
        mins = 0;
      }
      return `${hours}:${mins.toString().padStart(2, '0')}`;
    }

    if (col.isFloat) return parseFloat(val).toFixed(2);
    if (col.isInt) return parseInt(val, 10);

    return val;
  };

  const totalPages = Math.ceil(totalFlights / rowsPerPage);

  return (
    <div className="w-full p-6 space-y-4 font-sans">
      {isMaster && (
        <div className="flex flex-wrap items-center justify-end gap-4 p-1">
          <FlightCategorySelect value={filters.category} onChange={category => { setFilters(previous => ({ ...previous, category })); setCurrentPage(1); }} />
          <ActualsUploadButton onComplete={() => { setFilters(previous => ({ ...previous, category: "Actual" })); setCurrentPage(1); }} />
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-base font-medium text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 shadow-lg shadow-emerald-500/20 transition-all disabled:opacity-70"
          >
            {downloading ? <Loader2 className="animate-spin" size={16} /> : <Download size={16} />}
            <span>{downloading ? "Downloading..." : "Download Excel"}</span>
          </button>
        </div>
      )}

      <div className="bg-white/70 dark:bg-slate-900/60 backdrop-blur-xl border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden flex flex-col h-[70vh]">
        <div className="flex-1 overflow-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-100/90 dark:bg-slate-800/90 sticky top-0 z-20 backdrop-blur-sm shadow-sm">
              <tr>
                <th className="p-3 w-16 text-center text-sm font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 sticky left-0 z-30">
                  #
                </th>
                {visibleColumns.map((col) => (
                  <th
                    key={col.id} // Fix: Used col.id instead of col.key to prevent React loop conflicts
                    className="p-3 text-sm font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700"
                    style={{ minWidth: col.minWidth }}
                  >
                    <div className="flex flex-col gap-1">
                      <div
                        className="flex items-center gap-1 cursor-pointer hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                        onClick={() => handleSort(col.key)}
                      >
                        {col.label}
                        {sortConfig.key === col.key ? (
                          sortConfig.direction === "Up" ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                        ) : (
                          <ArrowUp size={12} className="opacity-0 group-hover:opacity-30" />
                        )}
                      </div>
                      {col.filterable === false ? (
                        <div className="h-7 mt-1 rounded border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/30" />
                      ) : (
                        <TableInput
                          name={col.key} // Maintains filter bindings to the correct DB schema field
                          value={filters[col.key]}
                          onChange={handleFilterChange}
                          placeholder="Filter..."
                        />
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading && flgtsTableData.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length + 1} className="p-20 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 text-slate-500">
                      <Loader2 className="animate-spin text-indigo-500" size={32} />
                      <span className="text-base">Loading flights...</span>
                    </div>
                  </td>
                </tr>
              ) : flgtsTableData.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length + 1} className="p-10 text-center text-slate-500 text-base italic">
                    No flights found matching your filters.
                  </td>
                </tr>
              ) : (
                <AnimatePresence>
                  {sortedData.map((row, index) => (
                    <motion.tr
                      key={row._id || index}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="group hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="p-3 text-center text-sm font-medium text-slate-500 sticky left-0 bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm group-hover:bg-slate-50 dark:group-hover:bg-slate-800/50 border-r border-slate-100 dark:border-slate-800">
                        {(currentPage - 1) * rowsPerPage + index + 1}
                      </td>
                      {visibleColumns.map((col) => (
                        <td key={col.id} className="p-3 text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {renderCell(row, col)}
                        </td>
                      ))}
                    </motion.tr>
                  ))}
                </AnimatePresence>
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 p-4 bg-slate-50/80 dark:bg-slate-900/80 flex items-center justify-between">
          <div className="text-sm text-slate-500 dark:text-slate-400">
            Showing {(currentPage - 1) * rowsPerPage + 1} to {Math.min(currentPage * rowsPerPage, totalFlights)} of {totalFlights} flights
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1 || loading}
              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-slate-600"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300 px-2">
              Page {currentPage} of {totalPages || 1}
            </span>
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages || totalPages === 0 || loading}
              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-slate-600"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FlgtsTable;
