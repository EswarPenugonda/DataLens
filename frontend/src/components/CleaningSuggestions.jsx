import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  Info,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  fetchCleaningSuggestions,
  previewCleanDataset,
} from "../services/api";

export default function CleaningSuggestions({ sessionId, refreshKey }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Track checked suggestion IDs, selected methods, and custom fill values
  const [selectedIds, setSelectedIds] = useState({});
  const [methodOverrides, setMethodOverrides] = useState({});
  const [customValues, setCustomValues] = useState({});

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewResult, setPreviewResult] = useState(null);

  useEffect(() => {
    let isMounted = true;

    async function loadSuggestions() {
      setLoading(true);
      setError("");
      setPreviewResult(null);
      setPreviewError("");
      try {
        const result = await fetchCleaningSuggestions(sessionId);
        if (!isMounted) return;

        setData(result);

        // Pre-populate default method choices (nothing auto-selected until user checks or clicks Select All)
        const defaults = {};
        const checks = {};
        result.suggestions.forEach((s) => {
          if (s.actionable && s.proposed_operation) {
            checks[s.id] = false;
            if (s.proposed_operation.method) {
              defaults[s.id] = s.proposed_operation.method;
            }
          }
        });
        setSelectedIds(checks);
        setMethodOverrides(defaults);
        setCustomValues({});
      } catch (err) {
        if (isMounted) {
          setError(err.message || "Failed to load cleaning suggestions.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadSuggestions();
    return () => {
      isMounted = false;
    };
  }, [sessionId, refreshKey]);

  function toggleSelection(id) {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
    setPreviewResult(null);
  }

  function setAllActionable(checked) {
    if (!data) return;
    const next = {};
    data.suggestions.forEach((s) => {
      if (s.actionable) next[s.id] = checked;
    });
    setSelectedIds(next);
    setPreviewResult(null);
  }

  function buildSelectedOperations() {
    if (!data) return [];
    return data.suggestions
      .filter((s) => s.actionable && s.proposed_operation && selectedIds[s.id])
      .map((s) => {
        const op = { ...s.proposed_operation };
        if (methodOverrides[s.id]) {
          op.method = methodOverrides[s.id];
        }
        if (op.method === "custom") {
          op.custom_value = customValues[s.id] ?? "";
        }
        return op;
      });
  }

  async function handlePreviewChanges() {
    const operations = buildSelectedOperations();
    if (operations.length === 0) {
      setPreviewError("Select at least one cleaning suggestion to preview.");
      return;
    }

    setPreviewLoading(true);
    setPreviewError("");
    try {
      const result = await previewCleanDataset(sessionId, operations);
      setPreviewResult(result);
    } catch (err) {
      setPreviewError(err.message || "Could not generate cleaning preview.");
    } finally {
      setPreviewLoading(false);
    }
  }

  if (loading) {
    return (
      <section className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm flex items-center justify-center gap-3 text-sm text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span>Generating explainable cleaning suggestions...</span>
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

  if (!data) return null;

  const selectedCount = Object.values(selectedIds).filter(Boolean).length;

  return (
    <section className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            Explainable Cleaning Suggestions ({data.total_suggestions})
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Review why each issue matters, choose your preferred method, and
            preview changes safely before anything is modified.
          </p>
        </div>

        {data.actionable_count > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAllActionable(true)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Select All ({data.actionable_count})
            </button>
            <button
              type="button"
              onClick={() => setAllActionable(false)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Clear Selection
            </button>
            <button
              type="button"
              onClick={handlePreviewChanges}
              disabled={previewLoading || selectedCount === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              {previewLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              Preview Selected ({selectedCount})
            </button>
          </div>
        )}
      </div>

      {/* Empty State */}
      {data.suggestions.length === 0 && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-sm text-emerald-800 flex items-center gap-2.5">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>
            No quality issues detected! Your dataset already looks clean.
          </span>
        </div>
      )}

      {/* Suggestion Cards */}
      <div className="space-y-4">
        {data.suggestions.map((item) => {
          const isChecked = Boolean(selectedIds[item.id]);
          const activeMethod =
            methodOverrides[item.id] ?? item.proposed_operation?.method ?? "";

          return (
            <div
              key={item.id}
              className={`rounded-2xl border p-5 shadow-sm transition ${
                !item.actionable
                  ? "bg-amber-50/50 border-amber-200"
                  : isChecked
                  ? "bg-indigo-50/30 border-indigo-300"
                  : "bg-white border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3 flex-1 min-w-[240px]">
                  {item.actionable ? (
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelection(item.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                    />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {item.problem}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                        Target: {item.target}
                      </span>
                      {!item.actionable && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800 border border-amber-300">
                          Human Review Only
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed flex items-start gap-1.5">
                      <Info className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span>{item.reason}</span>
                    </p>
                  </div>
                </div>

                {/* Method Selector (when multiple methods exist) */}
                {item.actionable && item.available_methods.length > 0 && (
                  <div className="flex flex-col gap-2 min-w-[230px]">
                    <select
                      value={activeMethod}
                      onChange={(e) => {
                        setMethodOverrides((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }));
                        setPreviewResult(null);
                      }}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                    >
                      {item.available_methods.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>

                    {activeMethod === "custom" && (
                      <input
                        type="text"
                        value={customValues[item.id] ?? ""}
                        onChange={(e) => {
                          setCustomValues((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }));
                          setPreviewResult(null);
                        }}
                        placeholder="Enter custom replacement value..."
                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Sample Before -> After Changes */}
              {item.sample_changes && item.sample_changes.length > 0 && (
                <div className="mt-4 pt-3 border-t border-slate-200/80">
                  <p className="text-[11px] font-medium text-slate-500 mb-2">
                    Expected Effect Preview ({item.preview_summary})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {item.sample_changes.map((chg, idx) => (
                      <div
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px]"
                      >
                        {chg.row_number !== "-" && (
                          <span className="text-slate-400">
                            Row {chg.row_number}:
                          </span>
                        )}
                        <span className="text-rose-600 line-through">
                          {String(chg.before)}
                        </span>
                        <ArrowRight className="h-3 w-3 text-slate-400" />
                        <span className="text-emerald-700 font-medium">
                          {String(chg.after)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Preview Error */}
      {previewError && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs text-rose-700">
          {previewError}
        </div>
      )}

      {/* Dry-Run Preview Result */}
      {previewResult && (
        <div className="bg-white rounded-2xl border-2 border-indigo-300 p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-indigo-950">
                Dry-Run Preview (Before Applying Changes)
              </h3>
              <p className="text-xs text-slate-600">
                Simulated in memory — your original and working CSV files have
                not been modified yet.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
              {previewResult.operations_count} operation(s) simulated
            </span>
          </div>

          {/* Impact Deltas */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500">Rows</span>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {previewResult.impact.rows_before} →{" "}
                <span className="text-indigo-600">
                  {previewResult.impact.rows_after}
                </span>
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500">Columns</span>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {previewResult.impact.columns_before} →{" "}
                <span className="text-indigo-600">
                  {previewResult.impact.columns_after}
                </span>
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500">Missing Cells</span>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {previewResult.impact.missing_cells_before} →{" "}
                <span className="text-emerald-600">
                  {previewResult.impact.missing_cells_after}
                </span>
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500">Duplicate Rows</span>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {previewResult.impact.duplicates_before} →{" "}
                <span className="text-emerald-600">
                  {previewResult.impact.duplicates_after}
                </span>
              </p>
            </div>
          </div>

          {/* Step Summaries */}
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-700">
              Planned Operations:
            </p>
            <ul className="list-disc list-inside text-xs text-slate-600 space-y-0.5">
              {previewResult.step_summaries.map((msg, i) => (
                <li key={i}>{msg}</li>
              ))}
            </ul>
          </div>

          {/* Sample Rows After */}
          {previewResult.sample_rows_after.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="min-w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-slate-500 font-semibold">
                      #
                    </th>
                    {previewResult.columns_after.map((col) => (
                      <th
                        key={col}
                        className="px-3 py-2 text-slate-800 font-semibold whitespace-nowrap"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewResult.sample_rows_after.map((row) => (
                    <tr key={row._row_number}>
                      <td className="px-3 py-2 text-slate-400">
                        {row._row_number}
                      </td>
                      {previewResult.columns_after.map((col) => (
                        <td
                          key={col}
                          className="px-3 py-2 whitespace-nowrap text-slate-700"
                        >
                          {row[col] === null ? (
                            <span className="italic text-rose-500">null</span>
                          ) : (
                            String(row[col])
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
