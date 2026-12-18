import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";

function ScoreBar({ label, value }) {
  return (
    <div>
      <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
        <span>{label}</span>
        <span>{value}%</span>
      </div>
      <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
        <div
          className="h-full rounded-full bg-indigo-600 transition-all"
          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

export default function QualityAnalysis({
  report,
  loading,
  error,
  onApplyContext,
}) {
  const [showRulesPanel, setShowRulesPanel] = useState(false);
  const [category, setCategory] = useState(report?.context?.category || "");
  const [description, setDescription] = useState(
    report?.context?.description || ""
  );
  const [ruleColumn, setRuleColumn] = useState("");
  const [minValue, setMinValue] = useState("");
  const [maxValue, setMaxValue] = useState("");
  const [allowedValues, setAllowedValues] = useState("");
  const [rulesMap, setRulesMap] = useState(report?.context?.rules || {});

  if (loading && !report) {
    return (
      <section className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm flex items-center justify-center gap-3 text-sm text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span>Analyzing dataset quality...</span>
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

  if (!report) return null;

  const { overview, quality_score: score, columns, domain_rule_violations: violations } = report;
  const formatIssueCount =
    overview.whitespace_issue_count +
    overview.case_inconsistency_groups_count +
    overview.inconsistent_date_columns_count;

  function handleAddRule() {
    const targetCol = ruleColumn || columns[0]?.name;
    if (!targetCol) return;

    const nextRule = {};
    if (minValue !== "") nextRule.min_value = Number(minValue);
    if (maxValue !== "") nextRule.max_value = Number(maxValue);
    if (allowedValues.trim() !== "") {
      nextRule.allowed_values = allowedValues.trim();
    }
    if (Object.keys(nextRule).length === 0) return;

    setRulesMap((prev) => ({
      ...prev,
      [targetCol]: nextRule,
    }));
    setMinValue("");
    setMaxValue("");
    setAllowedValues("");
  }

  function handleRemoveRule(colName) {
    setRulesMap((prev) => {
      const updated = { ...prev };
      delete updated[colName];
      return updated;
    });
  }

  function handleSubmitContext(event) {
    event.preventDefault();
    onApplyContext({
      category: category.trim(),
      description: description.trim(),
      rules: rulesMap,
    });
  }

  return (
    <section className="space-y-6">
      {/* 1. Explainable Quality Score Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
        <div className="flex items-center gap-4">
          <div className="h-20 w-20 rounded-2xl bg-indigo-50 border border-indigo-200 flex flex-col items-center justify-center shrink-0">
            <span className="text-2xl font-bold text-indigo-700">
              {score.overall}
            </span>
            <span className="text-[11px] font-medium text-indigo-500">
              / 100
            </span>
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
              Quality Indicator
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {score.explanation}
            </p>
          </div>
        </div>

        <div className="md:col-span-2 space-y-3 bg-slate-50 rounded-xl p-4 border border-slate-200">
          <ScoreBar label="Completeness (45%)" value={score.completeness} />
          <ScoreBar label="Uniqueness (25%)" value={score.uniqueness} />
          <ScoreBar label="Consistency (30%)" value={score.consistency} />
        </div>
      </div>

      {/* 2. Issue Summary Grid */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Missing Cells</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {overview.missing_cells}{" "}
            <span className="text-xs font-normal text-slate-500">
              ({overview.missing_pct}%)
            </span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Duplicate Rows</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {overview.duplicate_rows_count}{" "}
            <span className="text-xs font-normal text-slate-500">
              ({overview.duplicate_rows_pct}%)
            </span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Type Mismatches</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {overview.type_mismatch_count}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Format Issues</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {formatIssueCount}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm col-span-2 md:col-span-1">
          <p className="text-xs font-medium text-slate-500">
            Flagged Anomalies
          </p>
          <p className="mt-1 text-xl font-bold text-amber-600">
            {overview.flagged_anomalies_count}
          </p>
          <p className="text-[11px] text-slate-500">Flagged for review</p>
        </div>
      </div>

      {/* Duplicate Row Notice */}
      {overview.duplicate_rows_count > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">
              {overview.duplicate_rows_count} exact duplicate row(s) detected.
            </span>{" "}
            First duplicate row number(s):{" "}
            <span className="font-medium">
              {overview.duplicate_row_numbers.join(", ")}
            </span>
            .
          </div>
        </div>
      )}

      {/* 3. Optional Domain Context & Custom Validation Rules */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRulesPanel((open) => !open)}
          className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Optional Domain Context &amp; Custom Validation Rules
              </h3>
              <p className="text-xs text-slate-500">
                Add valid numeric ranges or allowed categories specific to your
                dataset.
              </p>
            </div>
          </div>
          {showRulesPanel ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>

        {showRulesPanel && (
          <form
            onSubmit={handleSubmitContext}
            className="px-6 pb-6 pt-2 border-t border-slate-200 space-y-4 bg-slate-50/50"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Dataset Category (optional)
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="e.g., Student Grades, E-commerce Orders"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Purpose / Description (optional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g., Exam scores out of 100 across branches"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                />
              </div>
            </div>

            {/* Add Rule Row */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <p className="text-xs font-semibold text-slate-800">
                Add Column Validation Rule
              </p>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
                <select
                  value={ruleColumn || columns[0]?.name || ""}
                  onChange={(e) => setRuleColumn(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  {columns.map((col) => (
                    <option key={col.name} value={col.name}>
                      {col.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={minValue}
                  onChange={(e) => setMinValue(e.target.value)}
                  placeholder="Min value"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  value={maxValue}
                  onChange={(e) => setMaxValue(e.target.value)}
                  placeholder="Max value"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={allowedValues}
                  onChange={(e) => setAllowedValues(e.target.value)}
                  placeholder="Allowed (comma-separated)"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddRule}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Rule
                </button>
              </div>

              {Object.keys(rulesMap).length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {Object.entries(rulesMap).map(([colName, r]) => (
                    <span
                      key={colName}
                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-800"
                    >
                      <strong>{colName}:</strong>
                      <span>
                        {r.min_value !== undefined ? `min ${r.min_value} ` : ""}
                        {r.max_value !== undefined ? `max ${r.max_value} ` : ""}
                        {r.allowed_values ? `allowed [${r.allowed_values}]` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveRule(colName)}
                        className="text-indigo-500 hover:text-rose-600 cursor-pointer"
                        title="Remove rule"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Apply Rules &amp; Re-Analyze
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Domain Rule Violations (if any) */}
      {violations && violations.length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-2">
          <p className="text-sm font-semibold text-rose-800 flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            Custom Validation Rule Violations ({violations.length})
          </p>
          <ul className="space-y-1 text-xs text-rose-700 list-disc list-inside">
            {violations.map((v, idx) => (
              <li key={idx}>
                <strong>{v.column}</strong> failed <code>{v.rule}</code> (
                {v.violation_count} row(s), e.g.{" "}
                {v.samples.map((s) => String(s)).join(", ")})
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 4. Per-Column Detailed Quality Breakdown */}
      <div className="space-y-4">
        <h3 className="text-base font-semibold text-slate-900">
          Column-by-Column Quality Breakdown
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {columns.map((col) => {
            const hasIssue =
              col.missing_count > 0 ||
              col.type_mismatches.count > 0 ||
              Boolean(col.semantic_issues) ||
              col.format_issues.whitespace_count > 0 ||
              col.format_issues.case_inconsistency_groups.length > 0 ||
              col.format_issues.inconsistent_date_formats.length > 0 ||
              (col.format_issues.invalid_date_count || 0) > 0 ||
              col.anomalies.count > 0;

            return (
              <div
                key={col.name}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-semibold text-slate-900">
                        {col.name}
                      </h4>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                        {col.inferred_type}
                      </span>
                      {col.semantic_role && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {col.semantic_role}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Present: {col.non_null_count} • Missing:{" "}
                      <span
                        className={
                          col.missing_count > 0
                            ? "text-rose-600 font-semibold"
                            : ""
                        }
                      >
                        {col.missing_count} ({col.missing_pct}%)
                      </span>{" "}
                      • Unique: {col.unique_count}
                    </p>
                  </div>

                  {!hasIssue ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="h-3 w-3" />
                      Clean
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                      <Info className="h-3 w-3" />
                      Review
                    </span>
                  )}
                </div>

                {/* Detected Column Issues */}
                <div className="space-y-1.5 text-xs">
                  {col.semantic_issues?.role === "phone" && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900">
                      <strong>Phone format / length:</strong>{" "}
                      {col.semantic_issues.needs_normalization_count} formatted
                      value(s) (e.g.{" "}
                      {col.semantic_issues.formatted_samples.join(", ") || "none"})
                      {col.semantic_issues.invalid_short_count > 0 &&
                        ` • ${col.semantic_issues.invalid_short_count} short/invalid (e.g. ${col.semantic_issues.invalid_samples.join(", ")})`}
                    </div>
                  )}

                  {col.semantic_issues?.role === "email" && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-rose-800">
                      <strong>Invalid emails:</strong>{" "}
                      {col.semantic_issues.invalid_count} value(s) (e.g.{" "}
                      {col.semantic_issues.invalid_samples.join(", ")})
                    </div>
                  )}

                  {col.type_mismatches.count > 0 && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-rose-800 space-y-1">
                      <div>
                        <strong>Type mismatch ({col.type_mismatches.expected_type}):</strong>{" "}
                        {col.type_mismatches.count} value(s)
                        {col.type_mismatches.samples?.length > 0 &&
                          ` • Non-numeric: ${col.type_mismatches.samples.join(", ")}`}
                      </div>
                      {col.type_mismatches.convertible_samples?.length > 0 && (
                        <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                          <strong>Smart-convertible:</strong>{" "}
                          {col.type_mismatches.convertible_samples
                            .map((s) => `${s.from} → ${s.to}`)
                            .join(", ")}
                        </div>
                      )}
                    </div>
                  )}

                  {col.format_issues.whitespace_count > 0 && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900">
                      <strong>Extra whitespace:</strong>{" "}
                      {col.format_issues.whitespace_count} value(s) (e.g.{" "}
                      {col.format_issues.whitespace_samples.join(", ")})
                    </div>
                  )}

                  {col.format_issues.case_inconsistency_groups.length > 0 && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900">
                      <strong>Inconsistent casing:</strong>{" "}
                      {col.format_issues.case_inconsistency_groups
                        .map((grp) => grp.join(" / "))
                        .join("; ")}
                    </div>
                  )}

                  {col.format_issues.inconsistent_date_formats.length > 0 && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900">
                      <strong>Mixed date formats:</strong>{" "}
                      {col.format_issues.inconsistent_date_formats.join(" vs ")}
                    </div>
                  )}

                  {(col.format_issues.invalid_date_count || 0) > 0 && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-rose-800">
                      <strong>Invalid dates:</strong>{" "}
                      {col.format_issues.invalid_date_count} value(s) (e.g.{" "}
                      {col.format_issues.invalid_date_samples.join(", ")})
                    </div>
                  )}

                  {col.anomalies.count > 0 && (
                    <div className="rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-2 text-indigo-900">
                      <strong>
                        {col.anomalies.count} potential anomaly/anomalies (
                        {col.anomalies.method}):
                      </strong>{" "}
                      {col.anomalies.samples
                        .map((s) => `row ${s.row_number}: ${s.value}`)
                        .join(", ")}
                      <div className="text-[11px] text-indigo-700 mt-0.5">
                        {col.anomalies.note}
                      </div>
                    </div>
                  )}
                </div>

                {/* Numeric Stats */}
                {col.statistics && (
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                    <div>
                      <span className="text-slate-500">Mean:</span>{" "}
                      <strong>{col.statistics.mean}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Median:</span>{" "}
                      <strong>{col.statistics.median}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Std:</span>{" "}
                      <strong>{col.statistics.std}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Min:</span>{" "}
                      <strong>{col.statistics.min}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Max:</span>{" "}
                      <strong>{col.statistics.max}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Q1–Q3:</span>{" "}
                      <strong>
                        {col.statistics.q1}–{col.statistics.q3}
                      </strong>
                    </div>
                  </div>
                )}

                {/* Categorical Frequencies */}
                {!col.statistics && col.categorical_top_values.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {col.categorical_top_values.slice(0, 6).map((item) => (
                      <span
                        key={item.value}
                        className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[11px] text-slate-700"
                      >
                        {item.value}: <strong>{item.count}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
