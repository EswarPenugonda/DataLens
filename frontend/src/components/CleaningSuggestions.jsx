import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  Info,
  Loader2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  applyCleanDataset,
  fetchCleaningSuggestions,
  previewCleanDataset,
} from "../services/api";

export default function CleaningSuggestions({
  sessionId,
  refreshKey,
  columns = [],
  onCleaningApplied,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Track checked suggestion IDs, selected methods, and custom fill values
  const [selectedIds, setSelectedIds] = useState({});
  const [methodOverrides, setMethodOverrides] = useState({});
  const [customValues, setCustomValues] = useState({});

  // Custom column type/range/disallowed rules queued by user
  const [customRules, setCustomRules] = useState([]);
  const [ruleCol, setRuleCol] = useState("");
  const [ruleTargetType, setRuleTargetType] = useState("auto");
  const [ruleMin, setRuleMin] = useState("");
  const [ruleMax, setRuleMax] = useState("");
  const [ruleDisallowed, setRuleDisallowed] = useState("");
  const [ruleAction, setRuleAction] = useState("set_null");

  const [previewLoading, setPreviewLoading] = useState(false);
  const [applyLoading, setApplyLoading] = useState(false);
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
        setCustomRules([]);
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

  function handleAddCustomRule() {
    const targetCol = ruleCol || columns[0]?.name;
    if (!targetCol) return;

    const rule = {
      id: `${Date.now()}_${targetCol}`,
      op: "apply_custom_rule",
      column: targetCol,
      target_type: ruleTargetType,
      min_value: ruleMin !== "" ? Number(ruleMin) : "",
      max_value: ruleMax !== "" ? Number(ruleMax) : "",
      disallowed_values: ruleDisallowed.trim(),
      action: ruleAction,
    };
    setCustomRules((prev) => [...prev, rule]);
    setRuleMin("");
    setRuleMax("");
    setRuleDisallowed("");
    setPreviewResult(null);
  }

  function handleRemoveCustomRule(id) {
    setCustomRules((prev) => prev.filter((r) => r.id !== id));
    setPreviewResult(null);
  }

  function buildSelectedOperations() {
    const fromSuggestions = !data
      ? []
      : data.suggestions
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

    const fromCustomRules = customRules.map(({ id, ...op }) => op);
    return [...fromSuggestions, ...fromCustomRules];
  }

  async function handlePreviewChanges() {
    const operations = buildSelectedOperations();
    if (operations.length === 0) {
      setPreviewError("Select at least one cleaning suggestion or add a custom rule to preview.");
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

  async function handleApplyChanges() {
    const operations = buildSelectedOperations();
    if (operations.length === 0) {
      setPreviewError("Select at least one cleaning suggestion or add a custom rule to apply.");
      return;
    }

    setApplyLoading(true);
    setPreviewError("");
    try {
      const comparison = await applyCleanDataset(sessionId, operations);
      if (onCleaningApplied) {
        onCleaningApplied(comparison);
      }
    } catch (err) {
      setPreviewError(err.message || "Could not apply cleaning operations.");
    } finally {
      setApplyLoading(false);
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

  const selectedCount =
    Object.values(selectedIds).filter(Boolean).length + customRules.length;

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
            Review why each issue matters, customize column rules, preview
            changes safely, and apply approved fixes to your working copy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.actionable_count > 0 && (
            <>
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
            </>
          )}
          <button
            type="button"
            onClick={handlePreviewChanges}
            disabled={previewLoading || applyLoading || selectedCount === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-indigo-600 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {previewLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
            Preview ({selectedCount})
          </button>
          <button
            type="button"
            onClick={handleApplyChanges}
            disabled={applyLoading || previewLoading || selectedCount === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {applyLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            Apply Approved ({selectedCount})
          </button>
        </div>
      </div>

      {/* Custom Column Type & Range Rule Builder */}
      {columns.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Custom Column Type &amp; Range Cleaner
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Define your own datatype, valid numeric range (e.g.{" "}
            <code>quantity ≥ 0</code>, <code>rating 1–5</code>), or disallowed
            values (e.g. <code>unknown, free</code>) for any column.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5">
            <select
              value={ruleCol || columns[0]?.name || ""}
              onChange={(e) => setRuleCol(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              {columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={ruleTargetType}
              onChange={(e) => setRuleTargetType(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="auto">Type: Keep / Auto</option>
              <option value="smart_numeric">Type: Smart Numeric</option>
              <option value="datetime">Type: Date (YYYY-MM-DD)</option>
              <option value="phone_last10">Type: Phone (10-digit)</option>
              <option value="text">Type: Clean Text</option>
            </select>

            <input
              type="number"
              value={ruleMin}
              onChange={(e) => setRuleMin(e.target.value)}
              placeholder="Min valid"
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
            />

            <input
              type="number"
              value={ruleMax}
              onChange={(e) => setRuleMax(e.target.value)}
              placeholder="Max valid"
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
            />

            <input
              type="text"
              value={ruleDisallowed}
              onChange={(e) => setRuleDisallowed(e.target.value)}
              placeholder="Disallowed (e.g. unknown)"
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
            />

            <div className="flex gap-1.5">
              <select
                value={ruleAction}
                onChange={(e) => setRuleAction(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="set_null">Invalid → null</option>
                <option value="drop_rows">Drop rows</option>
              </select>
              <button
                type="button"
                onClick={handleAddCustomRule}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {customRules.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {customRules.map((r) => (
                <span
                  key={r.id}
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900"
                >
                  <strong>{r.column}</strong>
                  <span>
                    [{r.target_type}]
                    {r.min_value !== "" ? ` min:${r.min_value}` : ""}
                    {r.max_value !== "" ? ` max:${r.max_value}` : ""}
                    {r.disallowed_values ? ` ban:${r.disallowed_values}` : ""} →{" "}
                    {r.action}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCustomRule(r.id)}
                    className="text-indigo-500 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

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
