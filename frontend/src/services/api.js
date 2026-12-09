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
