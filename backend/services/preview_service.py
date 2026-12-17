import math
import re

import numpy as np
import pandas as pd

from services.dataset_service import load_dataset

DATE_HINT_PATTERN = re.compile(r"[-/:]")


def _to_json_safe(value):
    """Convert Pandas/NumPy values (including NaN) into JSON-safe Python primitives."""
    if value is None:
        return None
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass

    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        num = float(value)
        return None if (math.isnan(num) or math.isinf(num)) else num
    if isinstance(value, (np.bool_, bool)):
        return bool(value)
    if isinstance(value, (int, str)):
        return value
    return str(value)


def _is_blank_cell(value) -> bool:
    """Return True if a cell is null/NaN or contains only whitespace."""
    if value is None:
        return True
    try:
        if pd.isna(value):
            return True
    except (TypeError, ValueError):
        pass
    if isinstance(value, str) and value.strip() == "":
        return True
    return False


def infer_column_type(series: pd.Series) -> str:
    """Infer a beginner-friendly semantic data type for a Pandas Series."""
    non_null = series.dropna()
    if non_null.empty:
        return "empty"

    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_integer_dtype(series):
        return "integer"
    if pd.api.types.is_float_dtype(series):
        return "float"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"

    # For text/object columns, check if non-empty values look like dates
    as_text = non_null.astype(str).str.strip()
    as_text = as_text[as_text != ""]
    if as_text.empty:
        return "empty"

    sample_text = as_text.head(50)
    if sample_text.str.contains(DATE_HINT_PATTERN, regex=True).mean() >= 0.8:
        parsed_dates = pd.to_datetime(sample_text, format="mixed", errors="coerce")
        if parsed_dates.notna().mean() >= 0.8:
            return "datetime"

    return "text"


def get_dataset_preview(
    session_id: str,
    version: str = "working",
    page: int = 1,
    page_size: int = 20,
) -> dict:
    """Build paginated preview rows, column metadata, and empty row/column checks."""
    df, metadata = load_dataset(session_id, version=version)

    total_rows = int(len(df))
    total_columns = int(len(df.columns))

    # Clamp pagination inputs safely
    page_size = max(1, min(int(page_size), 100))
    total_pages = max(1, math.ceil(total_rows / page_size))
    page = max(1, min(int(page), total_pages))

    start_idx = (page - 1) * page_size
    end_idx = start_idx + page_size
    page_df = df.iloc[start_idx:end_idx]

    # Detect completely empty rows (all cells null or whitespace)
    blank_mask = df.apply(lambda col: col.map(_is_blank_cell))
    empty_row_mask = blank_mask.all(axis=1)
    empty_row_numbers = [int(idx) + 1 for idx in df.index[empty_row_mask].tolist()]

    empty_col_mask = blank_mask.all(axis=0)
    empty_columns = [str(col) for col in df.columns[empty_col_mask].tolist()]

    # Build column details for inspection
    columns_info = []
    for col_name in df.columns:
        series = df[col_name]
        col_blank_count = int(blank_mask[col_name].sum())
        non_blank_series = series[~blank_mask[col_name]]

        samples = [
            _to_json_safe(v) for v in non_blank_series.head(5).tolist()
        ]

        columns_info.append({
            "name": str(col_name),
            "inferred_type": infer_column_type(series),
            "pandas_dtype": str(series.dtype),
            "non_null_count": int(total_rows - col_blank_count),
            "missing_count": col_blank_count,
            "unique_count": int(non_blank_series.nunique()),
            "is_empty": bool(col_blank_count == total_rows),
            "sample_values": samples,
        })

    # Convert only the current page of rows into JSON-safe dicts
    rows_payload = []
    for offset, (_, row) in enumerate(page_df.iterrows()):
        row_dict = {"_row_number": start_idx + offset + 1}
        for col_name in df.columns:
            row_dict[str(col_name)] = _to_json_safe(row[col_name])
        rows_payload.append(row_dict)

    return {
        "session_id": session_id,
        "filename": metadata.get("filename"),
        "version": version,
        "total_rows": total_rows,
        "total_columns": total_columns,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "empty_rows_count": len(empty_row_numbers),
        "empty_row_numbers": empty_row_numbers[:20],
        "empty_columns_count": len(empty_columns),
        "empty_columns": empty_columns,
        "columns": columns_info,
        "rows": rows_payload,
    }
