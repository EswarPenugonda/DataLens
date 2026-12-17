import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Eye,
  Loader2,
  Rows3,
  Table2,
} from "lucide-react";
import { fetchDatasetPreview } from "../services/api";

const TYPE_BADGE_STYLES = {
  integer: "bg-blue-50 text-blue-700 border-blue-200",
  float: "bg-cyan-50 text-cyan-700 border-cyan-200",
  boolean: "bg-purple-50 text-purple-700 border-purple-200",
  datetime: "bg-amber-50 text-amber-700 border-amber-200",
  text: "bg-slate-100 text-slate-700 border-slate-200",
  empty: "bg-rose-50 text-rose-700 border-rose-200",
};

function renderCellValue(value) {
  if (value === null || value === undefined) {
    return (
      <span className="inline-block px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 text-xs italic border border-rose-100">
        null
      </span>
    );
  }
  if (typeof value === "string" && value.length > 0 && value.trim() === "") {
    return (
      <span
        title={`Whitespace only (${value.length} chars)`}
        className="inline-block px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-xs italic border border-amber-200"
      >
        whitespace
      </span>
    );
  }
  return <span className="text-slate-800">{String(value)}</span>;
}

export default function DatasetPreview({ sessionId }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [preview, setPreview] = useState(null);
  const [selectedColumnName, setSelectedColumnName] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Reset to page 1 when a new dataset session is uploaded
  useEffect(() => {
    setPage(1);
    setSelectedColumnName(null);
  }, [sessionId]);

  useEffect(() => {
    let isMounted = true;

    async function loadPreview() {
      setLoading(true);
      setError("");
      try {
        const data = await fetchDatasetPreview(sessionId, { page, pageSize });
        if (isMounted) {
          setPreview(data);
          setSelectedColumnName((prev) =>
            prev && data.columns.some((c) => c.name === prev)
              ? prev
              : data.columns[0]?.name || null
          );
        }
      } catch (err) {
        if (isMounted) {
          setError(err.message || "Failed to load dataset preview.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadPreview();
    return () => {
      isMounted = false;
    };
  }, [sessionId, page, pageSize]);

  if (loading && !preview) {
    return (
      <section className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm flex items-center justify-center gap-3 text-slate-600 text-sm">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span>Loading dataset preview...</span>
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

  if (!preview) return null;

  const selectedColumn = preview.columns.find(
    (col) => col.name === selectedColumnName
  );
  const emptyRowSet = new Set(preview.empty_row_numbers || []);

  return (
    <section className="space-y-6">
      {/* 1. Dataset Structure Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Rows3 className="h-4 w-4 text-indigo-500" />
            Total Rows
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {preview.total_rows.toLocaleString()}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Columns3 className="h-4 w-4 text-indigo-500" />
            Total Columns
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {preview.total_columns}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Empty Rows
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {preview.empty_rows_count}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <AlertTriangle className="h-4 w-4 text-rose-500" />
            Empty Columns
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {preview.empty_columns_count}
          </p>
        </div>
      </div>

      {/* 2. Empty Rows / Columns Alert */}
      {(preview.empty_rows_count > 0 || preview.empty_columns_count > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900 space-y-1">
          <p className="font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            Empty structure detected
          </p>
          {preview.empty_rows_count > 0 && (
            <p className="text-xs text-amber-800">
              Empty row numbers (first shown):{" "}
              <span className="font-medium">
                {preview.empty_row_numbers.join(", ")}
                {preview.empty_rows_count > preview.empty_row_numbers.length
                  ? "..."
                  : ""}
              </span>
            </p>
          )}
          {preview.empty_columns_count > 0 && (
            <p className="text-xs text-amber-800">
              Completely empty columns:{" "}
              <span className="font-medium">
                {preview.empty_columns.join(", ")}
              </span>
            </p>
          )}
        </div>
      )}

      {/* 3. Column Inspector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Eye className="h-4 w-4 text-indigo-600" />
              Column Explorer &amp; Inferred Types
            </h3>
            <p className="text-xs text-slate-500">
              Click any column below (or any table header) to inspect its type,
              missing count, and sample values.
            </p>
          </div>
        </div>

        {/* Clickable Column Chips */}
        <div className="flex flex-wrap gap-2">
          {preview.columns.map((col) => {
            const isSelected = col.name === selectedColumnName;
            const badgeStyle =
              TYPE_BADGE_STYLES[col.inferred_type] || TYPE_BADGE_STYLES.text;
            return (
              <button
                key={col.name}
                type="button"
                onClick={() => setSelectedColumnName(col.name)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  isSelected
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300"
                }`}
              >
                <span>{col.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] border ${
                    isSelected
                      ? "bg-indigo-500 text-white border-indigo-400"
                      : badgeStyle
                  }`}
                >
                  {col.inferred_type}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Column Details */}
        {selectedColumn && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-slate-900">
                  {selectedColumn.name}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
                    TYPE_BADGE_STYLES[selectedColumn.inferred_type] ||
                    TYPE_BADGE_STYLES.text
                  }`}
                >
                  {selectedColumn.inferred_type}
                </span>
                <span className="text-xs text-slate-500">
                  (Pandas: <code>{selectedColumn.pandas_dtype}</code>)
                </span>
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-slate-600 pt-1">
                <span>
                  Present:{" "}
                  <strong className="text-slate-900">
                    {selectedColumn.non_null_count}
                  </strong>
                </span>
                <span>
                  Missing:{" "}
                  <strong
                    className={
                      selectedColumn.missing_count > 0
                        ? "text-rose-600"
                        : "text-slate-900"
                    }
                  >
                    {selectedColumn.missing_count}
                  </strong>
                </span>
                <span>
                  Unique values:{" "}
                  <strong className="text-slate-900">
                    {selectedColumn.unique_count}
                  </strong>
                </span>
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500 mb-1.5">
                Sample Values
              </p>
              {selectedColumn.sample_values.length === 0 ? (
                <p className="text-xs italic text-rose-600">
                  No non-empty values in this column.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selectedColumn.sample_values.map((val, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-xs text-slate-700"
                    >
                      {String(val)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 4. Interactive Paginated Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Table2 className="h-4 w-4 text-indigo-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Dataset Preview
            </h3>
            {loading && (
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <label htmlFor="page-size-select">Rows per page:</label>
            <select
              id="page-size-select"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap border-r border-slate-200">
                  #
                </th>
                {preview.columns.map((col) => {
                  const isSelected = col.name === selectedColumnName;
                  return (
                    <th
                      key={col.name}
                      onClick={() => setSelectedColumnName(col.name)}
                      className={`px-4 py-3 whitespace-nowrap cursor-pointer transition ${
                        isSelected ? "bg-indigo-50/70" : "hover:bg-slate-100"
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900">
                        {col.name}
                      </div>
                      <div className="text-[11px] font-normal text-slate-500">
                        {col.inferred_type}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {preview.rows.map((row) => {
                const isEmptyRow = emptyRowSet.has(row._row_number);
                return (
                  <tr
                    key={row._row_number}
                    className={
                      isEmptyRow ? "bg-amber-50/50" : "hover:bg-slate-50/80"
                    }
                  >
                    <td className="px-4 py-2.5 text-xs font-medium text-slate-400 border-r border-slate-100 whitespace-nowrap">
                      {row._row_number}
                      {isEmptyRow && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                          empty
                        </span>
                      )}
                    </td>
                    {preview.columns.map((col) => {
                      const isSelected = col.name === selectedColumnName;
                      return (
                        <td
                          key={col.name}
                          className={`px-4 py-2.5 text-xs whitespace-nowrap max-w-xs truncate ${
                            isSelected ? "bg-indigo-50/30" : ""
                          }`}
                        >
                          {renderCellValue(row[col.name])}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span>
            Page <strong>{preview.page}</strong> of{" "}
            <strong>{preview.total_pages}</strong> ({preview.total_rows} total
            rows)
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={preview.page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <button
              type="button"
              disabled={preview.page >= preview.total_pages || loading}
              onClick={() =>
                setPage((p) => Math.min(preview.total_pages, p + 1))
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
