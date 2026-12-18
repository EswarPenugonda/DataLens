/**
 * Ask the Flask backend (/api/health) whether the server is alive.
 */
export async function checkHealth() {
  const response = await fetch("/api/health");
  if (!response.ok) {
    throw new Error(`Backend returned status ${response.status}`);
  }
  return response.json();
}

/**
 * Upload a CSV file to the Flask backend (/api/upload) for validation and session setup.
 */
export async function uploadDataset(file) {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/upload", {
    method: "POST",
    body: formData,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Upload failed (status ${response.status})`);
  }
  return data;
}

/**
 * Fetch a paginated preview, column metadata, and empty-row/column checks.
 */
export async function fetchDatasetPreview(
  sessionId,
  { version = "working", page = 1, pageSize = 20 } = {}
) {
  const params = new URLSearchParams({
    version,
    page: String(page),
    page_size: String(pageSize),
  });

  const response = await fetch(
    `/api/dataset/${encodeURIComponent(sessionId)}/preview?${params.toString()}`
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || `Could not load dataset preview (status ${response.status})`
    );
  }
  return data;
}

/**
 * Run automated data quality analysis (optionally with custom domain context & rules).
 */
export async function analyzeDataset(
  sessionId,
  { version = "working", context = null } = {}
) {
  const params = new URLSearchParams({ version });
  const url = `/api/dataset/${encodeURIComponent(sessionId)}/analyze?${params.toString()}`;

  const options = context
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ context }),
      }
    : { method: "GET" };

  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || `Could not analyze dataset (status ${response.status})`
    );
  }
  return data;
}

/**
 * Fetch available Matplotlib statistical plot options (numeric columns & capabilities).
 */
export async function fetchPlotOptions(sessionId, version = "working") {
  const params = new URLSearchParams({ version });
  const response = await fetch(
    `/api/dataset/${encodeURIComponent(sessionId)}/plots/options?${params.toString()}`
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || `Could not load plot options (status ${response.status})`
    );
  }
  return data;
}

/**
 * Build the image URL for an on-demand Matplotlib statistical plot.
 */
export function getPlotImageUrl(
  sessionId,
  plotType,
  { column = "", version = "working", cacheKey = "" } = {}
) {
  const params = new URLSearchParams({ version });
  if (column) params.set("column", column);
  if (cacheKey) params.set("t", String(cacheKey));
  return `/api/dataset/${encodeURIComponent(sessionId)}/plots/${encodeURIComponent(
    plotType
  )}?${params.toString()}`;
}

/**
 * Fetch explainable cleaning suggestions for the active working dataset.
 */
export async function fetchCleaningSuggestions(sessionId) {
  const response = await fetch(
    `/api/dataset/${encodeURIComponent(sessionId)}/suggestions`
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || `Could not load suggestions (status ${response.status})`
    );
  }
  return data;
}

/**
 * Dry-run selected cleaning operations in memory without saving changes.
 */
export async function previewCleanDataset(sessionId, operations) {
  const response = await fetch(
    `/api/dataset/${encodeURIComponent(sessionId)}/preview-clean`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operations }),
    }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || `Could not preview cleaning (status ${response.status})`
    );
  }
  return data;
}

/**
 * Apply user-approved cleaning operations to working.csv (original.csv stays untouched).
 */
export async function applyCleanDataset(sessionId, operations) {
  const response = await fetch(
    `/api/dataset/${encodeURIComponent(sessionId)}/clean`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operations }),
    }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || `Could not apply cleaning (status ${response.status})`
    );
  }
  return data;
}

/**
 * Restore working.csv back to the untouched original.csv.
 */
export async function resetDatasetToOriginal(sessionId) {
  const response = await fetch(
    `/api/dataset/${encodeURIComponent(sessionId)}/reset`,
    { method: "POST" }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || `Could not reset dataset (status ${response.status})`
    );
  }
  return data;
}

/**
 * Fetch the before-vs-after comparison between original.csv and working.csv.
 */
export async function fetchBeforeAfterComparison(sessionId) {
  const response = await fetch(
    `/api/dataset/${encodeURIComponent(sessionId)}/compare`
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || `Could not load comparison (status ${response.status})`
    );
  }
  return data;
}
