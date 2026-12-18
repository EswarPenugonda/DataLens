import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  GitCompare,
  History,
  Loader2,
  RotateCcw,
} from "lucide-react";
import {
  fetchBeforeAfterComparison,
  resetDatasetToOriginal,
} from "../services/api";

function DeltaBadge({ delta, lowerIsBetter = true }) {
  if (delta === 0) {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-600">
        No change
      </span>
    );
  }
  const improved = lowerIsBetter ? delta < 0 : delta > 0;
  const sign = delta > 0 ? `+${delta}` : `${delta}`;
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
        improved
          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
          : "bg-amber-50 text-amber-800 border border-amber-200"
      }`}
    >
      {sign}
    </span>
  );
}

export default function BeforeAfterCompare({
  sessionId,
  refreshKey,
  onResetComplete,
}) {
  const [comparison, setComparison] = useState(null);
  const [loading, setLoading] = useState(true);
  const [resetLoading, setResetLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;

    async function loadComparison() {
      setLoading(true);
      setError("");
      try {
        const data = await fetchBeforeAfterComparison(sessionId);
        if (isMounted) setComparison(data);
      } catch (err) {
        if (isMounted) {
          setError(err.message || "Could not load before-and-after comparison.");
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadComparison();
    return () => {
      isMounted = false;
    };
  }, [sessionId, refreshKey]);

  async function handleReset() {
    setResetLoading(true);
    setError("");
    try {
      const resetData = await resetDatasetToOriginal(sessionId);
      setComparison(resetData);
      if (onResetComplete) {
        onResetComplete(resetData);
      }
    } catch (err) {
      setError(err.message || "Failed to reset dataset to original.");
    } finally {
      setResetLoading(false);
    }
  }

  if (loading && !comparison) {
    return (
      <section className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm flex items-center justify-center gap-3 text-sm text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span>Comparing original and cleaned datasets...</span>
      </section>
    );
  }

  if (error) {
    return (
      <section className="bg-rose-50 rounded-2xl border border-rose-200 p-6 text-sm text-rose-700">
        {error}
      </section>
    );
  }

  if (!comparison) return null;

  const { metrics, quality_score: qScore, applied_batches: batches, column_comparison: colComp } =
    comparison;

  const chartData = [
    {
      metric: "Missing Cells",
      Original: metrics.missing_cells.before,
      Cleaned: metrics.missing_cells.after,
    },
    {
      metric: "Duplicates",
      Original: metrics.duplicate_rows.before,
      Cleaned: metrics.duplicate_rows.after,
    },
    {
      metric: "Type Mismatches",
      Original: metrics.type_mismatches.before,
      Cleaned: metrics.type_mismatches.after,
    },
    {
      metric: "Whitespace",
      Original: metrics.whitespace_issues.before,
      Cleaned: metrics.whitespace_issues.after,
    },
  ];

  const metricCards = [
    { label: "Total Rows", data: metrics.rows, lowerIsBetter: false },
    { label: "Total Columns", data: metrics.columns, lowerIsBetter: false },
    { label: "Missing Cells", data: metrics.missing_cells, lowerIsBetter: true },
    { label: "Duplicate Rows", data: metrics.duplicate_rows, lowerIsBetter: true },
    { label: "Type Mismatches", data: metrics.type_mismatches, lowerIsBetter: true },
    { label: "Whitespace Issues", data: metrics.whitespace_issues, lowerIsBetter: true },
  ];

  return (
    <section className="space-y-6">
      {/* Header + Reset Button */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-indigo-600" />
            Before-and-After Comparison
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Compares your untouched original CSV against your cleaned working
            copy.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          disabled={!comparison.has_changes || resetLoading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          {resetLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5" />
          )}
          Reset to Original CSV
        </button>
      </div>

      {!comparison.has_changes && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-xs text-slate-600">
          No cleaning operations have been applied yet. Go to{" "}
          <strong>4. Cleaning Suggestions</strong>, select fixes or custom
          rules, and click <strong>Apply Approved</strong> to see before-and-after
          improvements here!
        </div>
      )}

      {/* Metric Comparison Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {metricCards.map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2"
          >
            <p className="text-xs font-medium text-slate-500">{card.label}</p>
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <span>{card.data.before}</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              <span className="text-indigo-600">{card.data.after}</span>
            </div>
            <DeltaBadge
              delta={card.data.delta}
              lowerIsBetter={card.lowerIsBetter}
            />
          </div>
        ))}
      </div>

      {/* Quality Score + Recharts Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Quality Score Change
          </h3>
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-slate-100 px-4 py-3 text-center">
              <p className="text-[11px] text-slate-500">Original</p>
              <p className="text-xl font-bold text-slate-800">
                {qScore.before.overall}
              </p>
            </div>
            <ArrowRight className="h-5 w-5 text-slate-400" />
            <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-4 py-3 text-center">
              <p className="text-[11px] text-indigo-600">Cleaned</p>
              <p className="text-xl font-bold text-indigo-700">
                {qScore.after.overall}
              </p>
            </div>
            <DeltaBadge delta={qScore.delta} lowerIsBetter={false} />
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Completeness: {qScore.before.completeness}% →{" "}
            <strong>{qScore.after.completeness}%</strong> • Uniqueness:{" "}
            {qScore.before.uniqueness}% →{" "}
            <strong>{qScore.after.uniqueness}%</strong> • Consistency:{" "}
            {qScore.before.consistency}% →{" "}
            <strong>{qScore.after.consistency}%</strong>
          </p>
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Issues Before vs. After (Recharts)
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="metric" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="Original" fill="#94a3b8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Cleaned" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Applied Operations History */}
      {batches.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <History className="h-4 w-4 text-indigo-600" />
            Applied Cleaning Log ({batches.length} batch)
          </h3>
          <div className="space-y-3">
            {batches.map((b) => (
              <div
                key={b.batch_number}
                className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1"
              >
                <p className="font-semibold text-slate-800">
                  Batch #{b.batch_number}
                </p>
                <ul className="list-disc list-inside text-slate-600 space-y-0.5">
                  {b.step_summaries.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Per-Column Before vs After Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Column-Level Before vs. After
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold text-slate-700">Column</th>
                <th className="px-4 py-3 font-semibold text-slate-700">Status</th>
                <th className="px-4 py-3 font-semibold text-slate-700">Type Before</th>
                <th className="px-4 py-3 font-semibold text-slate-700">Type After</th>
                <th className="px-4 py-3 font-semibold text-slate-700">Missing Before</th>
                <th className="px-4 py-3 font-semibold text-slate-700">Missing After</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {colComp.map((c) => (
                <tr key={c.name} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-slate-900">{c.name}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] ${
                        c.status === "removed"
                          ? "bg-rose-50 text-rose-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{c.type_before}</td>
                  <td className="px-4 py-2.5 font-medium text-indigo-700">{c.type_after}</td>
                  <td className="px-4 py-2.5 text-slate-600">{c.missing_before}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{c.missing_after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
