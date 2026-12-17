import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Image as ImageIcon, Loader2 } from "lucide-react";
import { fetchPlotOptions, getPlotImageUrl } from "../services/api";

const PIE_COLORS = ["#4f46e5", "#f59e0b", "#e11d48"];

export default function QualityDashboard({ sessionId, report }) {
  const [selectedCatCol, setSelectedCatCol] = useState("");
  const [plotOptions, setPlotOptions] = useState(null);
  const [selectedNumCol, setSelectedNumCol] = useState("");
  const [plotsLoading, setPlotsLoading] = useState(true);
  const [plotsError, setPlotsError] = useState("");

  const categoricalCols = (report?.columns || []).filter(
    (col) => col.categorical_top_values && col.categorical_top_values.length > 0
  );

  // Pick a default categorical column whenever the analysis report updates
  useEffect(() => {
    if (categoricalCols.length === 0) {
      setSelectedCatCol("");
    } else if (!categoricalCols.some((c) => c.name === selectedCatCol)) {
      setSelectedCatCol(categoricalCols[0].name);
    }
  }, [report]);

  // Load Matplotlib plot options from the backend
  useEffect(() => {
    let isMounted = true;

    async function loadOptions() {
      setPlotsLoading(true);
      setPlotsError("");
      try {
        const opts = await fetchPlotOptions(sessionId);
        if (isMounted) {
          setPlotOptions(opts);
          setSelectedNumCol((prev) =>
            prev && opts.numeric_columns.includes(prev)
              ? prev
              : opts.numeric_columns[0] || ""
          );
        }
      } catch (err) {
        if (isMounted) {
          setPlotsError(err.message || "Could not load statistical plot options.");
        }
      } finally {
        if (isMounted) {
          setPlotsLoading(false);
        }
      }
    }

    loadOptions();
    return () => {
      isMounted = false;
    };
  }, [sessionId, report]);

  if (!report) {
    return (
      <section className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm flex items-center justify-center gap-3 text-sm text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span>Preparing dashboard charts...</span>
      </section>
    );
  }

  // 1. Data for Recharts Missing Values Chart
  const missingChartData = report.columns.map((col) => ({
    column: col.name,
    missingPct: col.missing_pct,
    missingCount: col.missing_count,
  }));

  // 2. Data for Recharts Row Composition Donut (Unique vs Duplicate vs Empty)
  const totalRows = report.overview.total_rows;
  const dupRows = report.overview.duplicate_rows_count;
  const emptyRows = report.overview.empty_rows_count;
  const uniqueRows = Math.max(0, totalRows - dupRows - emptyRows);
  const rowPieData = [
    { name: "Unique Non-Empty Rows", value: uniqueRows },
    { name: "Duplicate Rows", value: dupRows },
    { name: "Empty Rows", value: emptyRows },
  ].filter((item) => item.value > 0);

  // 3. Data for Recharts Categorical Frequency Chart
  const activeCatColObj = categoricalCols.find(
    (c) => c.name === selectedCatCol
  );
  const catChartData = activeCatColObj?.categorical_top_values || [];

  const cacheKey = `${report.overview.total_rows}-${report.overview.missing_cells}`;

  return (
    <section className="space-y-8">
      {/* SECTION A: Recharts Interactive Browser Charts */}
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-600" />
            Interactive Quality Charts (Recharts)
          </h2>
          <p className="text-xs text-slate-500">
            Hover over bars and slices to inspect exact counts calculated by the
            backend.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Chart 1: Missing Value % per Column */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-800 mb-1">
              Missing Values by Column (%)
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Shows which columns have the highest share of missing entries.
            </p>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={missingChartData}
                  margin={{ top: 10, right: 16, left: 0, bottom: 24 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="column"
                    tick={{ fontSize: 11, fill: "#475569" }}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                  />
                  <YAxis
                    unit="%"
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: "#475569" }}
                  />
                  <Tooltip
                    formatter={(value, _name, props) => [
                      `${value}% (${props.payload.missingCount} cells)`,
                      "Missing",
                    ]}
                  />
                  <Bar
                    dataKey="missingPct"
                    fill="#4f46e5"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2: Row Integrity / Duplicates Donut */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-800 mb-1">
              Row Integrity &amp; Duplicate Breakdown
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Proportion of unique rows, duplicate rows, and empty rows.
            </p>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={rowPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {rowPieData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={PIE_COLORS[idx % PIE_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [`${value} rows`, "Count"]}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Chart 3: Categorical Frequencies */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">
                Categorical Value Frequencies
              </h3>
              <p className="text-xs text-slate-500">
                Top recurring values in text/categorical columns (helps spot
                inconsistent labels).
              </p>
            </div>

            {categoricalCols.length > 0 && (
              <select
                value={selectedCatCol}
                onChange={(e) => setSelectedCatCol(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                {categoricalCols.map((col) => (
                  <option key={col.name} value={col.name}>
                    Column: {col.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {categoricalCols.length === 0 ? (
            <p className="text-xs text-slate-500 italic py-6 text-center">
              No categorical columns available for frequency charting.
            </p>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={catChartData}
                  margin={{ top: 10, right: 16, left: 0, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="value"
                    tick={{ fontSize: 11, fill: "#475569" }}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "#475569" }}
                  />
                  <Tooltip formatter={(value) => [`${value} rows`, "Count"]} />
                  <Bar
                    dataKey="count"
                    fill="#0ea5e9"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* SECTION B: Matplotlib Backend Statistical Plots */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-indigo-600" />
              Statistical Plots &amp; Report Visuals (Matplotlib)
            </h2>
            <p className="text-xs text-slate-500">
              Generated on demand by Python + Matplotlib for distributions,
              outliers, and correlations.
            </p>
          </div>

          {plotOptions?.numeric_columns?.length > 0 && (
            <select
              value={selectedNumCol}
              onChange={(e) => setSelectedNumCol(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
            >
              {plotOptions.numeric_columns.map((colName) => (
                <option key={colName} value={colName}>
                  Numeric column: {colName}
                </option>
              ))}
            </select>
          )}
        </div>

        {plotsLoading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 flex items-center justify-center gap-2 text-xs text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            <span>Checking statistical plot options...</span>
          </div>
        ) : plotsError ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs text-rose-700">
            {plotsError}
          </div>
        ) : !plotOptions?.can_plot_histogram ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-xs text-slate-600 text-center">
            No numeric columns detected in this dataset, so Matplotlib
            histograms, box plots, and correlation heatmaps are not applicable.
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Histogram */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-800 mb-3">
                  Distribution Histogram ({selectedNumCol})
                </h3>
                <img
                  src={getPlotImageUrl(sessionId, "histogram", {
                    column: selectedNumCol,
                    cacheKey,
                  })}
                  alt={`Histogram for ${selectedNumCol}`}
                  className="w-full rounded-xl border border-slate-100"
                />
              </div>

              {/* Box Plot */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-800 mb-3">
                  Outlier &amp; Spread Box Plot ({selectedNumCol})
                </h3>
                <img
                  src={getPlotImageUrl(sessionId, "boxplot", {
                    column: selectedNumCol,
                    cacheKey,
                  })}
                  alt={`Box plot for ${selectedNumCol}`}
                  className="w-full rounded-xl border border-slate-100"
                />
              </div>
            </div>

            {/* Correlation Heatmap */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800 mb-3">
                Numeric Correlation Heatmap
              </h3>
              {plotOptions.can_plot_heatmap ? (
                <div className="max-w-2xl mx-auto">
                  <img
                    src={getPlotImageUrl(sessionId, "heatmap", { cacheKey })}
                    alt="Correlation Heatmap"
                    className="w-full rounded-xl border border-slate-100"
                  />
                </div>
              ) : (
                <p className="text-xs text-slate-500 italic">
                  At least 2 numeric columns are needed to compute a correlation
                  heatmap.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
