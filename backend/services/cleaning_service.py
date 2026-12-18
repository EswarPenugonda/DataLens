import re

import numpy as np
import pandas as pd

from services.analysis_service import analyze_dataset
from services.dataset_service import UploadValidationError, load_dataset
from services.preview_service import _is_blank_cell, _to_json_safe
from services.smart_parser import (
    EMAIL_REGEX,
    map_unique,
    normalize_phone_value,
    parse_smart_number,
    pick_clean_mode,
)


def _blank_to_na(series: pd.Series) -> pd.Series:
    """Convert whitespace-only strings to NaN without altering valid values."""
    return series.map(lambda v: np.nan if _is_blank_cell(v) else v)


def apply_single_operation(df: pd.DataFrame, operation: dict) -> tuple[pd.DataFrame, str]:
    """Apply one user-approved cleaning operation to a DataFrame copy and return a summary note."""
    op_type = operation.get("op")
    col = operation.get("column")
    updated = df.copy()

    if op_type == "remove_empty_rows":
        blank_mask = updated.apply(lambda s: s.map(_is_blank_cell))
        empty_mask = blank_mask.all(axis=1)
        removed = int(empty_mask.sum())
        updated = updated.loc[~empty_mask].reset_index(drop=True)
        return updated, f"Removed {removed} completely empty row(s)."

    if op_type == "drop_empty_columns":
        blank_mask = updated.apply(lambda s: s.map(_is_blank_cell))
        empty_cols = [c for c in updated.columns if blank_mask[c].all()]
        updated = updated.drop(columns=empty_cols)
        return updated, f"Dropped {len(empty_cols)} completely empty column(s): {', '.join(empty_cols) or 'none'}."

    if op_type == "remove_duplicates":
        before_len = len(updated)
        updated = updated.drop_duplicates(keep="first").reset_index(drop=True)
        removed = before_len - len(updated)
        return updated, f"Removed {removed} exact duplicate row(s)."

    # Column-level operations below require a valid column name
    if not col or col not in updated.columns:
        raise UploadValidationError(
            f"Column '{col}' was not found for operation '{op_type}'.", 400
        )

    if op_type == "trim_whitespace":
        def _clean_ws(val):
            if _is_blank_cell(val):
                return np.nan if pd.isna(val) else val
            return re.sub(r"\s{2,}", " ", str(val).strip())

        updated[col] = updated[col].map(_clean_ws)
        return updated, f"Trimmed extra whitespace in '{col}'."

    if op_type == "standardize_case":
        case_style = operation.get("method", "title")
        if case_style not in ("title", "lower", "upper"):
            raise UploadValidationError("Case style must be 'title', 'lower', or 'upper'.", 400)

        def _apply_case(val):
            if _is_blank_cell(val):
                return val
            text = str(val).strip()
            if case_style == "title":
                return text.title()
            if case_style == "lower":
                return text.lower()
            return text.upper()

        updated[col] = updated[col].map(_apply_case)
        return updated, f"Standardized text case in '{col}' to {case_style}."

    if op_type == "standardize_dates":
        series_clean = _blank_to_na(updated[col])
        parsed = map_unique(
            series_clean,
            lambda v: pd.to_datetime(str(v).strip(), format="mixed", errors="coerce")
            if pd.notna(v)
            else pd.NaT,
        )
        valid_mask = parsed.notna()
        invalid_mask = series_clean.notna() & (~valid_mask)
        updated[col] = parsed.dt.strftime("%Y-%m-%d").where(valid_mask, np.nan)
        return (
            updated,
            f"Standardized {int(valid_mask.sum())} date(s) in '{col}' to YYYY-MM-DD"
            + (f" ({int(invalid_mask.sum())} invalid date(s) set to null)." if invalid_mask.sum() else "."),
        )

    if op_type == "normalize_phone":
        mode = operation.get("method", "last10")
        if mode not in ("last10", "all_digits"):
            raise UploadValidationError(
                "Phone normalization mode must be 'last10' or 'all_digits'.", 400
            )
        series_clean = _blank_to_na(updated[col])
        updated[col] = map_unique(
            series_clean, lambda v: normalize_phone_value(v, mode=mode)
        )
        return updated, f"Normalized phone digits in '{col}' using '{mode}' mode."

    if op_type == "clean_invalid_emails":
        series_clean = _blank_to_na(updated[col])

        def _check_email(val):
            if pd.isna(val):
                return np.nan
            s = str(val).strip()
            return s.lower() if EMAIL_REGEX.match(s) else np.nan

        updated[col] = map_unique(series_clean, _check_email)
        return updated, f"Standardized valid emails in '{col}' and cleared invalid entries to null."

    if op_type == "convert_type":
        target_type = operation.get("method", "smart_numeric")
        if target_type == "smart_numeric":
            series_clean = _blank_to_na(updated[col])
            updated[col] = map_unique(series_clean, parse_smart_number)
            return updated, f"Smart-converted '{col}' to numeric (parsed number words, currency & units; unparseable → null)."
        if target_type == "numeric":
            cleaned = _blank_to_na(updated[col]).map(
                lambda v: str(v).strip() if pd.notna(v) else np.nan
            )
            updated[col] = pd.to_numeric(cleaned, errors="coerce")
            return updated, f"Converted '{col}' to numeric (invalid tokens set to missing)."
        if target_type == "datetime":
            series_clean = _blank_to_na(updated[col])
            parsed = map_unique(
                series_clean,
                lambda v: pd.to_datetime(str(v).strip(), format="mixed", errors="coerce")
                if pd.notna(v)
                else pd.NaT,
            )
            updated[col] = parsed.dt.strftime("%Y-%m-%d").where(parsed.notna(), np.nan)
            return updated, f"Converted '{col}' to standardized dates (YYYY-MM-DD)."
        if target_type == "keep_text":
            updated[col] = updated[col].map(
                lambda v: np.nan if _is_blank_cell(v) else re.sub(r"\s{2,}", " ", str(v).strip())
            )
            return updated, f"Kept '{col}' as cleaned text."
        raise UploadValidationError(
            "Target conversion type must be 'smart_numeric', 'numeric', 'datetime', or 'keep_text'.",
            400,
        )

    if op_type == "fill_missing":
        method = operation.get("method", "median")
        series_clean = _blank_to_na(updated[col])
        missing_mask = series_clean.isna()

        if method == "drop_rows":
            removed = int(missing_mask.sum())
            updated = updated.loc[~missing_mask].reset_index(drop=True)
            return updated, f"Removed {removed} row(s) with missing '{col}'."

        if method in ("mean", "median"):
            numeric_vals = map_unique(series_clean, parse_smart_number)
            if numeric_vals.dropna().empty:
                raise UploadValidationError(
                    f"Cannot compute {method} for non-numeric column '{col}'.", 400
                )
            fill_val = (
                float(numeric_vals.mean())
                if method == "mean"
                else float(numeric_vals.median())
            )
            fill_val = round(fill_val, 4)
            updated[col] = numeric_vals.fillna(fill_val)
            return updated, f"Filled {int(missing_mask.sum())} missing value(s) in '{col}' with {method} ({fill_val})."

        if method == "mode":
            fill_val = pick_clean_mode(series_clean)
            if fill_val is None:
                non_null = series_clean.dropna()
                if non_null.empty:
                    raise UploadValidationError(
                        f"Column '{col}' has no non-missing values to compute mode.", 400
                    )
                fill_val = non_null.mode().iloc[0]
            updated[col] = series_clean.fillna(fill_val)
            return updated, f"Filled {int(missing_mask.sum())} missing value(s) in '{col}' with mode ('{fill_val}')."

        if method == "custom":
            custom_val = operation.get("custom_value")
            if custom_val is None or str(custom_val).strip() == "":
                raise UploadValidationError(
                    f"Please provide a custom value for '{col}'.", 400
                )
            # If column is numeric, try casting custom_val to float/int cleanly
            if pd.api.types.is_numeric_dtype(updated[col]):
                try:
                    custom_val = float(custom_val)
                    if custom_val.is_integer():
                        custom_val = int(custom_val)
                except ValueError as exc:
                    raise UploadValidationError(
                        f"Custom value for numeric column '{col}' must be a number.", 400
                    ) from exc
            updated[col] = series_clean.fillna(custom_val)
            return updated, f"Filled {int(missing_mask.sum())} missing value(s) in '{col}' with '{custom_val}'."

        raise UploadValidationError(f"Unsupported fill_missing method '{method}'.", 400)

    raise UploadValidationError(f"Unsupported cleaning operation '{op_type}'.", 400)


def generate_cleaning_suggestions(session_id: str) -> dict:
    """Inspect analysis findings and build explainable, user-controllable suggestions."""
    report = analyze_dataset(session_id, version="working")
    df, _ = load_dataset(session_id, version="working")
    overview = report["overview"]
    suggestions = []

    # 1. Empty rows
    if overview["empty_rows_count"] > 0:
        suggestions.append({
            "id": "remove_empty_rows",
            "category": "empty_structure",
            "actionable": True,
            "problem": f"{overview['empty_rows_count']} completely empty row(s) found",
            "target": "Dataset rows",
            "affected_count": overview["empty_rows_count"],
            "reason": "Rows where every cell is blank add noise to row counts and downstream statistics without carrying any information.",
            "proposed_operation": {"op": "remove_empty_rows"},
            "available_methods": [{"value": "remove_empty_rows", "label": "Remove empty rows"}],
            "preview_summary": f"Removes {overview['empty_rows_count']} empty row(s) (e.g. row {', '.join(map(str, overview['empty_row_numbers'][:3]))}).",
            "sample_changes": [
                {"row_number": rn, "before": "(all blank)", "after": "(row removed)"}
                for rn in overview["empty_row_numbers"][:4]
            ],
        })

    # 2. Empty columns
    if overview["empty_columns_count"] > 0:
        suggestions.append({
            "id": "drop_empty_columns",
            "category": "empty_structure",
            "actionable": True,
            "problem": f"{overview['empty_columns_count']} completely empty column(s): {', '.join(overview['empty_columns'])}",
            "target": ", ".join(overview["empty_columns"]),
            "affected_count": overview["empty_columns_count"],
            "reason": "Columns with 100% missing values provide zero signal for analysis or machine learning.",
            "proposed_operation": {"op": "drop_empty_columns"},
            "available_methods": [{"value": "drop_empty_columns", "label": "Drop empty columns"}],
            "preview_summary": f"Drops empty column(s): {', '.join(overview['empty_columns'])}.",
            "sample_changes": [
                {"row_number": "-", "before": f"Column '{c}' (100% null)", "after": "(column removed)"}
                for c in overview["empty_columns"][:4]
            ],
        })

    # 3. Duplicate rows
    if overview["duplicate_rows_count"] > 0:
        suggestions.append({
            "id": "remove_duplicates",
            "category": "duplicates",
            "actionable": True,
            "problem": f"{overview['duplicate_rows_count']} exact duplicate row(s) ({overview['duplicate_rows_pct']}%)",
            "target": "Dataset rows",
            "affected_count": overview["duplicate_rows_count"],
            "reason": "Repeated identical records inflate counts, bias averages, and distort frequencies. Keeps the first occurrence and removes extras.",
            "proposed_operation": {"op": "remove_duplicates"},
            "available_methods": [{"value": "remove_duplicates", "label": "Remove duplicate rows (keep first)"}],
            "preview_summary": f"Removes {overview['duplicate_rows_count']} duplicate row(s) (e.g. row {', '.join(map(str, overview['duplicate_row_numbers'][:3]))}).",
            "sample_changes": [
                {"row_number": rn, "before": "Exact duplicate of earlier row", "after": "(row removed)"}
                for rn in overview["duplicate_row_numbers"][:4]
            ],
        })

    # 4. Per-column suggestions
    for col in report["columns"]:
        col_name = col["name"]
        if col["is_empty"]:
            continue

        # 4a-1. Phone normalization suggestion
        if col.get("semantic_issues") and col["semantic_issues"].get("role") == "phone":
            p_issue = col["semantic_issues"]
            sample_changes = [
                {"row_number": "-", "before": s, "after": str(normalize_phone_value(s, "last10"))}
                for s in p_issue["formatted_samples"][:3]
            ] + [
                {"row_number": "-", "before": s, "after": "null (too short)"}
                for s in p_issue["invalid_samples"][:2]
            ]
            suggestions.append({
                "id": f"normalize_phone__{col_name}",
                "category": "phone_normalization",
                "actionable": True,
                "problem": f"Phone formatting & short values detected in '{col_name}'",
                "target": col_name,
                "affected_count": p_issue["needs_normalization_count"] + p_issue["invalid_short_count"],
                "reason": "Phone columns are identifiers, not math numbers. Normalizing removes '+91-' / dashes while preserving digits as text.",
                "proposed_operation": {
                    "op": "normalize_phone",
                    "column": col_name,
                    "method": "last10",
                },
                "available_methods": [
                    {"value": "last10", "label": "Normalize to 10-digit local phone (invalid → null)"},
                    {"value": "all_digits", "label": "Keep all digits only (strip +, -, spaces)"},
                ],
                "preview_summary": f"Normalizes '{col_name}' phone numbers into consistent digit strings.",
                "sample_changes": sample_changes,
            })

        # 4a-2. Invalid email check
        if col.get("semantic_issues") and col["semantic_issues"].get("role") == "email":
            e_issue = col["semantic_issues"]
            suggestions.append({
                "id": f"clean_emails__{col_name}",
                "category": "email_validation",
                "actionable": True,
                "problem": f"{e_issue['invalid_count']} invalid email value(s) in '{col_name}'",
                "target": col_name,
                "affected_count": e_issue["invalid_count"],
                "reason": "Entries without a valid email structure (user@domain.tld) break contact workflows and should be cleared or fixed.",
                "proposed_operation": {
                    "op": "clean_invalid_emails",
                    "column": col_name,
                },
                "available_methods": [
                    {"value": "clean_invalid_emails", "label": "Lowercase valid emails & set invalid → null"}
                ],
                "preview_summary": f"Clears {e_issue['invalid_count']} invalid email(s) like {e_issue['invalid_samples'][:2]} to null.",
                "sample_changes": [
                    {"row_number": "-", "before": s, "after": "null (invalid email)"}
                    for s in e_issue["invalid_samples"][:4]
                ],
            })

        # 4a-3. Smart type mismatch -> convert type (user chooses target type!)
        if col["type_mismatches"]["count"] > 0:
            expected = col["type_mismatches"]["expected_type"]
            bad_samples = col["type_mismatches"]["samples"]
            conv_samples = col["type_mismatches"].get("convertible_samples", [])
            conv_count = col["type_mismatches"].get("convertible_count", 0)
            unparseable_count = col["type_mismatches"].get("unparseable_count", len(bad_samples))

            if expected in ("smart_numeric", "numeric"):
                sample_changes = [
                    {"row_number": "-", "before": item["from"], "after": str(item["to"])}
                    for item in conv_samples[:3]
                ] + [
                    {"row_number": "-", "before": str(v), "after": "null (unparseable)"}
                    for v in bad_samples[:2]
                ]
                suggestions.append({
                    "id": f"convert_type__{col_name}",
                    "category": "type_conversion",
                    "actionable": True,
                    "problem": (
                        f"'{col_name}' is stored as text ({conv_count} convertible like words/currency/units, "
                        f"{unparseable_count} non-numeric)"
                    ),
                    "target": col_name,
                    "affected_count": col["type_mismatches"]["count"],
                    "reason": (
                        f"Smart Numeric converts number words ('ten' → 10), currency ('₹6,879.36' → 6879.36), "
                        f"and units ('5 stars' → 5) into real numbers instead of throwing them into null. "
                        f"Only truly non-numeric text like {bad_samples[:3]} becomes null."
                    ),
                    "proposed_operation": {
                        "op": "convert_type",
                        "column": col_name,
                        "method": "smart_numeric",
                    },
                    "available_methods": [
                        {"value": "smart_numeric", "label": "Smart Convert to Numeric (words, currency & units)"},
                        {"value": "numeric", "label": "Strict Numeric only (non-digits → null)"},
                        {"value": "keep_text", "label": "Keep as Text (trim spaces only)"},
                    ],
                    "preview_summary": f"Converts {conv_count} formatted value(s) in '{col_name}' to numbers; {unparseable_count} unparseable → null.",
                    "sample_changes": sample_changes,
                })
            else:
                suggestions.append({
                    "id": f"convert_type__{col_name}",
                    "category": "type_conversion",
                    "actionable": True,
                    "problem": f"{col['type_mismatches']['count']} value(s) in '{col_name}' don't match expected '{expected}' type",
                    "target": col_name,
                    "affected_count": col["type_mismatches"]["count"],
                    "reason": f"'{col_name}' is mostly {expected}, but entries like {bad_samples} prevent proper typing.",
                    "proposed_operation": {
                        "op": "convert_type",
                        "column": col_name,
                        "method": expected,
                    },
                    "available_methods": [
                        {"value": expected, "label": f"Convert column to {expected} (unparseable → null)"},
                        {"value": "keep_text", "label": "Keep as Text (trim spaces only)"},
                    ],
                    "preview_summary": f"Parses '{col_name}' as {expected}; invalid entries like {bad_samples[:2]} become null.",
                    "sample_changes": [
                        {"row_number": "-", "before": str(v), "after": "null (missing)"}
                        for v in bad_samples[:4]
                    ],
                })

        # 4b. Whitespace
        if col["format_issues"]["whitespace_count"] > 0:
            ws_samples = []
            seen_ws = set()
            series_str = df[col_name].dropna().astype(str)
            for idx, val in series_str.items():
                cleaned = re.sub(r"\s{2,}", " ", val.strip())
                if val != cleaned and val not in seen_ws:
                    seen_ws.add(val)
                    ws_samples.append({
                        "row_number": int(idx) + 1,
                        "before": repr(val),
                        "after": repr(cleaned),
                    })
                if len(ws_samples) >= 4:
                    break

            suggestions.append({
                "id": f"trim_whitespace__{col_name}",
                "category": "whitespace",
                "actionable": True,
                "problem": f"{col['format_issues']['whitespace_count']} value(s) with extra spaces in '{col_name}'",
                "target": col_name,
                "affected_count": col["format_issues"]["whitespace_count"],
                "reason": "Leading, trailing, or double spaces cause identical categories like 'Delhi' and ' delhi ' to be counted separately.",
                "proposed_operation": {"op": "trim_whitespace", "column": col_name},
                "available_methods": [{"value": "trim_whitespace", "label": "Trim & collapse extra spaces"}],
                "preview_summary": f"Trims extra spaces in {col['format_issues']['whitespace_count']} value(s) in '{col_name}'.",
                "sample_changes": ws_samples,
            })

        # 4c. Case inconsistency
        if col["format_issues"]["case_inconsistency_groups"]:
            groups = col["format_issues"]["case_inconsistency_groups"]
            example_grp = groups[0]
            suggestions.append({
                "id": f"standardize_case__{col_name}",
                "category": "text_case",
                "actionable": True,
                "problem": f"Inconsistent capitalization in '{col_name}' ({', '.join(example_grp[:3])})",
                "target": col_name,
                "affected_count": len(groups),
                "reason": "Mixed casing splits identical labels across categories during grouping and charts.",
                "proposed_operation": {
                    "op": "standardize_case",
                    "column": col_name,
                    "method": "title",
                },
                "available_methods": [
                    {"value": "title", "label": "Title Case (e.g. Delhi)"},
                    {"value": "lower", "label": "lowercase (e.g. delhi)"},
                    {"value": "upper", "label": "UPPERCASE (e.g. DELHI)"},
                ],
                "preview_summary": f"Standardizes text casing in '{col_name}' (default: Title Case).",
                "sample_changes": [
                    {"row_number": "-", "before": val, "after": val.title()}
                    for val in example_grp[:4]
                ],
            })

        # 4d. Inconsistent or invalid date formats
        if (
            col["format_issues"]["inconsistent_date_formats"]
            or col["format_issues"].get("invalid_date_count", 0) > 0
        ):
            patterns = col["format_issues"]["inconsistent_date_formats"]
            invalid_dt_count = col["format_issues"].get("invalid_date_count", 0)
            invalid_dt_samples = col["format_issues"].get("invalid_date_samples", [])
            sample_vals = df[col_name].dropna().astype(str).drop_duplicates().head(4).tolist()
            parsed = pd.to_datetime(sample_vals, format="mixed", errors="coerce")
            sample_changes = [
                {
                    "row_number": "-",
                    "before": raw,
                    "after": p.strftime("%Y-%m-%d") if pd.notna(p) else "null (invalid date)",
                }
                for raw, p in zip(sample_vals, parsed)
            ] + [
                {"row_number": "-", "before": bad, "after": "null (invalid date)"}
                for bad in invalid_dt_samples[:2]
            ]
            problem_parts = []
            if patterns:
                problem_parts.append(f"mixed formats ({' vs '.join(patterns)})")
            if invalid_dt_count:
                problem_parts.append(f"{invalid_dt_count} invalid date(s)")
            suggestions.append({
                "id": f"standardize_dates__{col_name}",
                "category": "date_format",
                "actionable": True,
                "problem": f"Date issues in '{col_name}': {', '.join(problem_parts)}",
                "target": col_name,
                "affected_count": col["non_null_count"],
                "reason": "Mixed date styles break sorting/filtering, and impossible dates (like 32/13/2024) should be cleared to null instead of staying as fake strings.",
                "proposed_operation": {"op": "standardize_dates", "column": col_name},
                "available_methods": [{"value": "standardize_dates", "label": "Standardize to YYYY-MM-DD (invalid → null)"}],
                "preview_summary": f"Converts valid dates in '{col_name}' to ISO YYYY-MM-DD and sets {invalid_dt_count} invalid date(s) to null.",
                "sample_changes": sample_changes[:5],
            })

        # 4e. Missing values (never assume zero, never recommend junk modes!)
        if col["missing_count"] > 0:
            stats = col["statistics"] or col.get("smart_statistics")
            sem_role = col.get("semantic_role")

            if sem_role in ("phone", "email", "identifier"):
                recommended_method = "custom"
                rec_val = "custom value"
                reason = (
                    f"'{col_name}' is a {sem_role} column, so inventing values with 'mode' would duplicate someone else's contact/ID. "
                    "Provide an explicit placeholder or drop incomplete rows."
                )
                methods = [
                    {"value": "custom", "label": "Fill with custom placeholder (e.g. Not Provided)"},
                    {"value": "drop_rows", "label": "Drop rows with missing value"},
                ]
            elif stats:
                has_outliers = col["anomalies"]["count"] > 0
                recommended_method = "median" if has_outliers or col.get("smart_statistics") else "mean"
                rec_val = stats[recommended_method]
                reason = (
                    f"Median ({rec_val}) is recommended to preserve the distribution safely without assuming missing means zero."
                    if recommended_method == "median"
                    else f"Mean ({rec_val}) or Median ({stats['median']}) preserves the distribution without assuming missing means zero."
                )
                methods = [
                    {"value": "median", "label": f"Fill with Median ({stats['median']})"},
                    {"value": "mean", "label": f"Fill with Mean ({stats['mean']})"},
                    {"value": "custom", "label": "Fill with custom value"},
                    {"value": "drop_rows", "label": "Drop rows with missing value"},
                ]
            else:
                clean_mode = pick_clean_mode(df[col_name], normalize_case=True)
                if clean_mode is not None:
                    recommended_method = "mode"
                    rec_val = clean_mode
                    reason = f"Mode ('{clean_mode}') fills missing categories with the most common valid value (ignoring placeholder tokens), or choose custom."
                    methods = [
                        {"value": "mode", "label": f"Fill with clean Mode ('{clean_mode}')"},
                        {"value": "custom", "label": "Fill with custom value"},
                        {"value": "drop_rows", "label": "Drop rows with missing value"},
                    ]
                else:
                    recommended_method = "custom"
                    rec_val = "custom value"
                    reason = "No reliable non-placeholder mode was found for this column. Provide a custom label or drop missing rows."
                    methods = [
                        {"value": "custom", "label": "Fill with custom value"},
                        {"value": "drop_rows", "label": "Drop rows with missing value"},
                    ]

            blank_rows = [
                int(idx) + 1
                for idx, val in df[col_name].items()
                if _is_blank_cell(val)
            ][:4]
            suggestions.append({
                "id": f"fill_missing__{col_name}",
                "category": "missing_values",
                "actionable": True,
                "problem": f"{col['missing_count']} missing value(s) ({col['missing_pct']}%) in '{col_name}'",
                "target": col_name,
                "affected_count": col["missing_count"],
                "reason": reason,
                "proposed_operation": {
                    "op": "fill_missing",
                    "column": col_name,
                    "method": recommended_method,
                },
                "available_methods": methods,
                "preview_summary": f"Fills {col['missing_count']} missing cell(s) in '{col_name}' using {recommended_method} ({rec_val}).",
                "sample_changes": [
                    {"row_number": rn, "before": "null (missing)", "after": str(rec_val)}
                    for rn in blank_rows
                ],
            })

        # 4f. Potential anomalies (Flag for review ONLY — never auto-correct)
        if col["anomalies"]["count"] > 0:
            samples = col["anomalies"]["samples"]
            suggestions.append({
                "id": f"review_anomaly__{col_name}",
                "category": "anomaly_review",
                "actionable": False,
                "problem": f"{col['anomalies']['count']} potential statistical anomaly/anomalies in '{col_name}'",
                "target": col_name,
                "affected_count": col["anomalies"]["count"],
                "reason": (
                    f"Values outside {col['anomalies']['lower_bound']} to {col['anomalies']['upper_bound']} ({col['anomalies']['method']}) "
                    "are flagged for human review—DataLens never deletes or alters unusual values automatically because they may be valid extremes."
                ),
                "proposed_operation": None,
                "available_methods": [],
                "preview_summary": "Review flagged rows manually; no automatic modification is applied.",
                "sample_changes": [
                    {
                        "row_number": s["row_number"],
                        "before": str(s["value"]),
                        "after": "Flagged for human review",
                    }
                    for s in samples[:4]
                ],
            })

    return {
        "session_id": session_id,
        "total_suggestions": len(suggestions),
        "actionable_count": sum(1 for s in suggestions if s["actionable"]),
        "suggestions": suggestions,
    }


def preview_cleaning_operations(session_id: str, operations: list[dict]) -> dict:
    """Dry-run selected cleaning operations in memory without modifying working.csv."""
    if not isinstance(operations, list):
        raise UploadValidationError("operations must be a list.", 400)

    df_before, _ = load_dataset(session_id, version="working")
    df_after = df_before.copy()
    step_summaries = []

    for op in operations:
        if not isinstance(op, dict):
            raise UploadValidationError("Each operation must be an object.", 400)
        df_after, note = apply_single_operation(df_after, op)
        step_summaries.append(note)

    blank_before = df_before.apply(lambda s: s.map(_is_blank_cell))
    blank_after = df_after.apply(lambda s: s.map(_is_blank_cell))

    return {
        "session_id": session_id,
        "operations_count": len(operations),
        "step_summaries": step_summaries,
        "impact": {
            "rows_before": int(len(df_before)),
            "rows_after": int(len(df_after)),
            "columns_before": int(len(df_before.columns)),
            "columns_after": int(len(df_after.columns)),
            "missing_cells_before": int(blank_before.sum().sum()),
            "missing_cells_after": int(blank_after.sum().sum()),
            "duplicates_before": int(df_before.duplicated(keep="first").sum()),
            "duplicates_after": int(df_after.duplicated(keep="first").sum()),
        },
        "sample_rows_after": [
            {
                "_row_number": idx + 1,
                **{str(col): _to_json_safe(row[col]) for col in df_after.columns},
            }
            for idx, (_, row) in enumerate(df_after.head(5).iterrows())
        ],
        "columns_after": [str(c) for c in df_after.columns],
    }
