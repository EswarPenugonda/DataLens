import json
import re

import numpy as np
import pandas as pd

from services.dataset_service import get_session_dir, load_dataset
from services.preview_service import (
    DATE_HINT_PATTERN,
    _is_blank_cell,
    _to_json_safe,
    infer_column_type,
)


def _classify_date_pattern(raw_text: str) -> str:
    """Group date strings into readable format families to spot mixed styles."""
    s = raw_text.strip()
    if re.match(r"^\d{4}-\d{1,2}-\d{1,2}$", s):
        return "YYYY-MM-DD"
    if re.match(r"^\d{1,2}/\d{1,2}/\d{4}$", s):
        return "MM/DD/YYYY or DD/MM/YYYY"
    if re.match(r"^\d{1,2}-\d{1,2}-\d{4}$", s):
        return "DD-MM-YYYY or MM-DD-YYYY"
    if re.match(r"^\d{4}/\d{1,2}/\d{1,2}$", s):
        return "YYYY/MM/DD"
    if re.search(r"[A-Za-z]{3,}", s):
        return "Month name format"
    return "Other date format"


def _analyze_column(col_name: str, series: pd.Series, blank_series: pd.Series, total_rows: int) -> dict:
    """Run quality checks, statistics, format checks, and anomaly flags on one column."""
    missing_count = int(blank_series.sum())
    non_blank = series[~blank_series]
    non_null_count = int(len(non_blank))
    missing_pct = round((missing_count / total_rows) * 100, 2) if total_rows else 0.0
    inferred_type = infer_column_type(series)

    col_report = {
        "name": str(col_name),
        "inferred_type": inferred_type,
        "pandas_dtype": str(series.dtype),
        "non_null_count": non_null_count,
        "missing_count": missing_count,
        "missing_pct": missing_pct,
        "unique_count": int(non_blank.nunique()) if non_null_count else 0,
        "is_empty": bool(missing_count == total_rows),
        "type_mismatches": {"count": 0, "expected_type": inferred_type, "samples": []},
        "format_issues": {
            "whitespace_count": 0,
            "whitespace_samples": [],
            "case_inconsistency_groups": [],
            "inconsistent_date_formats": [],
        },
        "statistics": None,
        "categorical_top_values": [],
        "anomalies": {"count": 0, "method": "IQR (1.5x)", "samples": [], "note": ""},
    }

    if non_null_count == 0:
        return col_report

    as_str = non_blank.astype(str)

    # 1. Whitespace & text casing checks for text/date-like columns
    if inferred_type in ("text", "datetime"):
        ws_mask = (as_str != as_str.str.strip()) | as_str.str.contains(r"\s{2,}", regex=True)
        ws_vals = as_str[ws_mask]
        if not ws_vals.empty:
            col_report["format_issues"]["whitespace_count"] = int(len(ws_vals))
            col_report["format_issues"]["whitespace_samples"] = [
                repr(v) for v in ws_vals.head(5).tolist()
            ]

    if inferred_type == "text":
        # Check if multiple casing variants normalize to the same trimmed lowercase text
        normalized = as_str.str.strip().str.lower()
        grouped_variants = {}
        for orig_val, norm_val in zip(as_str.tolist(), normalized.tolist()):
            if norm_val == "":
                continue
            grouped_variants.setdefault(norm_val, set()).add(orig_val.strip())

        case_groups = [
            sorted(variants)
            for variants in grouped_variants.values()
            if len(variants) > 1
        ]
        col_report["format_issues"]["case_inconsistency_groups"] = case_groups[:5]

        # Type mismatch check: does a text column look mostly numeric or mostly dates?
        stripped = as_str.str.strip()
        numeric_parsed = pd.to_numeric(stripped, errors="coerce")
        numeric_ratio = float(numeric_parsed.notna().mean())

        if 0.65 <= numeric_ratio < 1.0:
            bad_vals = stripped[numeric_parsed.isna()]
            col_report["type_mismatches"] = {
                "count": int(len(bad_vals)),
                "expected_type": "numeric",
                "samples": bad_vals.head(5).tolist(),
            }
        elif stripped.str.contains(DATE_HINT_PATTERN, regex=True).mean() >= 0.65:
            dt_parsed = pd.to_datetime(stripped, format="mixed", errors="coerce")
            dt_ratio = float(dt_parsed.notna().mean())
            if 0.65 <= dt_ratio < 1.0:
                bad_vals = stripped[dt_parsed.isna()]
                col_report["type_mismatches"] = {
                    "count": int(len(bad_vals)),
                    "expected_type": "datetime",
                    "samples": bad_vals.head(5).tolist(),
                }

    # 2. Inconsistent date format detection
    if inferred_type == "datetime":
        patterns = sorted({_classify_date_pattern(v) for v in as_str.tolist()})
        if len(patterns) > 1:
            col_report["format_issues"]["inconsistent_date_formats"] = patterns

    # 3. Numeric statistics & IQR anomaly flagging
    if inferred_type in ("integer", "float"):
        numeric_series = pd.to_numeric(non_blank, errors="coerce").dropna()
        if not numeric_series.empty:
            q1 = float(numeric_series.quantile(0.25))
            q3 = float(numeric_series.quantile(0.75))
            iqr = q3 - q1

            col_report["statistics"] = {
                "mean": _to_json_safe(round(float(numeric_series.mean()), 4)),
                "median": _to_json_safe(round(float(numeric_series.median()), 4)),
                "min": _to_json_safe(round(float(numeric_series.min()), 4)),
                "max": _to_json_safe(round(float(numeric_series.max()), 4)),
                "std": _to_json_safe(
                    round(float(numeric_series.std()), 4)
                    if len(numeric_series) > 1
                    else 0.0
                ),
                "q1": _to_json_safe(round(q1, 4)),
                "q3": _to_json_safe(round(q3, 4)),
            }

            if len(numeric_series) >= 4 and iqr > 0:
                lower_bound = q1 - 1.5 * iqr
                upper_bound = q3 + 1.5 * iqr
                outlier_mask = (numeric_series < lower_bound) | (numeric_series > upper_bound)
                outliers = numeric_series[outlier_mask]
                if not outliers.empty:
                    col_report["anomalies"] = {
                        "count": int(len(outliers)),
                        "method": "IQR (1.5x)",
                        "lower_bound": round(lower_bound, 4),
                        "upper_bound": round(upper_bound, 4),
                        "samples": [
                            {
                                "row_number": int(idx) + 1,
                                "value": _to_json_safe(val),
                            }
                            for idx, val in outliers.head(10).items()
                        ],
                        "note": "Flagged for human review — unusual statistical values may still be valid data.",
                    }

    # 4. Categorical frequencies (for text, boolean, or low-cardinality integer columns)
    if inferred_type in ("text", "boolean") or (
        inferred_type == "integer" and col_report["unique_count"] <= 15
    ):
        top_counts = as_str.str.strip().value_counts().head(10)
        col_report["categorical_top_values"] = [
            {"value": str(val), "count": int(cnt)}
            for val, cnt in top_counts.items()
        ]

    return col_report


def _evaluate_domain_rules(df: pd.DataFrame, blank_mask: pd.DataFrame, context: dict) -> list[dict]:
    """Check optional user-provided domain validation rules against dataset columns."""
    rules = (context or {}).get("rules") or {}
    if not isinstance(rules, dict):
        return []

    violations = []
    for col_name, rule in rules.items():
        if col_name not in df.columns or not isinstance(rule, dict):
            continue

        non_blank = df[col_name][~blank_mask[col_name]]
        if non_blank.empty:
            continue

        # Expected numeric range check
        min_val = rule.get("min_value")
        max_val = rule.get("max_value")
        if min_val is not None or max_val is not None:
            nums = pd.to_numeric(non_blank, errors="coerce")
            if min_val is not None and min_val != "":
                bound = float(min_val)
                bad = nums[nums.notna() & (nums < bound)]
                if not bad.empty:
                    violations.append({
                        "column": col_name,
                        "rule": f"min_value >= {bound}",
                        "violation_count": int(len(bad)),
                        "samples": [_to_json_safe(v) for v in bad.head(5).tolist()],
                    })
            if max_val is not None and max_val != "":
                bound = float(max_val)
                bad = nums[nums.notna() & (nums > bound)]
                if not bad.empty:
                    violations.append({
                        "column": col_name,
                        "rule": f"max_value <= {bound}",
                        "violation_count": int(len(bad)),
                        "samples": [_to_json_safe(v) for v in bad.head(5).tolist()],
                    })

        # Allowed categories check
        allowed_raw = rule.get("allowed_values")
        if allowed_raw:
            if isinstance(allowed_raw, str):
                allowed_set = {v.strip() for v in allowed_raw.split(",") if v.strip()}
            elif isinstance(allowed_raw, list):
                allowed_set = {str(v).strip() for v in allowed_raw if str(v).strip()}
            else:
                allowed_set = set()

            if allowed_set:
                vals = non_blank.astype(str).str.strip()
                bad = vals[~vals.isin(allowed_set)]
                if not bad.empty:
                    violations.append({
                        "column": col_name,
                        "rule": f"allowed_values in {sorted(allowed_set)}",
                        "violation_count": int(len(bad)),
                        "samples": bad.head(5).tolist(),
                    })

    return violations


def save_and_load_context(session_id: str, context: dict | None) -> dict:
    """Persist optional domain context if provided, or load previously saved context."""
    context_path = get_session_dir(session_id) / "context.json"
    if context is not None:
        context_path.write_text(json.dumps(context, indent=2), encoding="utf-8")
        return context
    if context_path.exists():
        return json.loads(context_path.read_text(encoding="utf-8"))
    return {}


def analyze_dataset(
    session_id: str,
    version: str = "working",
    context: dict | None = None,
) -> dict:
    """Run automated general-purpose data quality analysis and return structured JSON."""
    df, metadata = load_dataset(session_id, version=version)
    active_context = save_and_load_context(session_id, context)

    total_rows = int(len(df))
    total_columns = int(len(df.columns))
    total_cells = total_rows * total_columns

    blank_mask = df.apply(lambda col: col.map(_is_blank_cell))
    total_missing_cells = int(blank_mask.sum().sum())
    missing_pct = round((total_missing_cells / total_cells) * 100, 2) if total_cells else 0.0

    # Empty rows & columns
    empty_row_mask = blank_mask.all(axis=1)
    empty_row_numbers = [int(idx) + 1 for idx in df.index[empty_row_mask].tolist()]
    empty_col_mask = blank_mask.all(axis=0)
    empty_columns = [str(col) for col in df.columns[empty_col_mask].tolist()]

    # Exact duplicate rows
    dup_mask = df.duplicated(keep="first")
    duplicate_rows_count = int(dup_mask.sum())
    duplicate_rows_pct = (
        round((duplicate_rows_count / total_rows) * 100, 2) if total_rows else 0.0
    )
    duplicate_row_numbers = [int(idx) + 1 for idx in df.index[dup_mask].tolist()]

    # Analyze each column
    columns_report = [
        _analyze_column(col_name, df[col_name], blank_mask[col_name], total_rows)
        for col_name in df.columns
    ]

    # Aggregate format, type mismatch, and anomaly counts
    total_type_mismatches = sum(c["type_mismatches"]["count"] for c in columns_report)
    total_whitespace_issues = sum(
        c["format_issues"]["whitespace_count"] for c in columns_report
    )
    total_case_groups = sum(
        len(c["format_issues"]["case_inconsistency_groups"]) for c in columns_report
    )
    total_date_format_cols = sum(
        1 for c in columns_report if c["format_issues"]["inconsistent_date_formats"]
    )
    total_anomalies = sum(c["anomalies"]["count"] for c in columns_report)

    # Optional user-provided domain validation rules
    domain_rule_violations = _evaluate_domain_rules(df, blank_mask, active_context)

    # Transparent, explainable quality indicator (never presented as absolute truth)
    completeness_score = max(0.0, 100.0 - missing_pct)
    uniqueness_score = max(0.0, 100.0 - duplicate_rows_pct)
    non_empty_cells = max(1, total_cells - total_missing_cells)
    issue_cells = total_type_mismatches + total_whitespace_issues
    consistency_score = max(0.0, 100.0 - min(100.0, (issue_cells / non_empty_cells) * 100.0))

    overall_score = round(
        0.45 * completeness_score + 0.25 * uniqueness_score + 0.30 * consistency_score,
        1,
    )

    return {
        "session_id": session_id,
        "filename": metadata.get("filename"),
        "version": version,
        "overview": {
            "total_rows": total_rows,
            "total_columns": total_columns,
            "total_cells": total_cells,
            "missing_cells": total_missing_cells,
            "missing_pct": missing_pct,
            "duplicate_rows_count": duplicate_rows_count,
            "duplicate_rows_pct": duplicate_rows_pct,
            "duplicate_row_numbers": duplicate_row_numbers[:20],
            "empty_rows_count": len(empty_row_numbers),
            "empty_row_numbers": empty_row_numbers[:20],
            "empty_columns_count": len(empty_columns),
            "empty_columns": empty_columns,
            "type_mismatch_count": total_type_mismatches,
            "whitespace_issue_count": total_whitespace_issues,
            "case_inconsistency_groups_count": total_case_groups,
            "inconsistent_date_columns_count": total_date_format_cols,
            "flagged_anomalies_count": total_anomalies,
        },
        "quality_score": {
            "overall": overall_score,
            "completeness": round(completeness_score, 1),
            "uniqueness": round(uniqueness_score, 1),
            "consistency": round(consistency_score, 1),
            "explanation": (
                "Weighted heuristic indicator: 45% Completeness (non-missing cells), "
                "25% Uniqueness (non-duplicate rows), and 30% Consistency (type matches "
                "and clean formatting). Anomalies are flagged for review and not penalized "
                "automatically. This score is a guide, not an absolute measure of correctness."
            ),
        },
        "columns": columns_report,
        "context": active_context,
        "domain_rule_violations": domain_rule_violations,
    }
