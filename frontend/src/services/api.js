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
