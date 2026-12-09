import { useEffect, useState } from "react";
import { checkHealth } from "./services/api";

export default function App() {
  const [backendStatus, setBackendStatus] = useState({
    loading: true,
    ok: false,
    message: "Checking backend connection...",
  });

  useEffect(() => {
    let isMounted = true;

    async function verifyConnection() {
      try {
        const data = await checkHealth();
        if (isMounted) {
          setBackendStatus({
            loading: false,
            ok: data.status === "ok",
            message: data.message || "Connected to Flask backend",
          });
        }
      } catch (err) {
        if (isMounted) {
          setBackendStatus({
            loading: false,
            ok: false,
            message: "Backend offline — start backend/app.py on port 5000",
          });
        }
      }
    }

    verifyConnection();
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Data<span className="text-indigo-600">Lens</span>
            </h1>
            <p className="text-xs text-slate-500">
              Understand. Analyze. Clean. Export.
            </p>
          </div>

          {/* Live Backend Connection Badge */}
          <div
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border ${
              backendStatus.loading
                ? "bg-slate-100 text-slate-600 border-slate-200"
                : backendStatus.ok
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-rose-50 text-rose-700 border-rose-200"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                backendStatus.loading
                  ? "bg-slate-400 animate-pulse"
                  : backendStatus.ok
                  ? "bg-emerald-500"
                  : "bg-rose-500"
              }`}
            />
            <span>{backendStatus.message}</span>
          </div>
        </div>
      </header>

      {/* Main Content Area (Features will be plugged in here step by step) */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm text-center">
          <h2 className="text-xl font-semibold text-slate-800">
            Welcome to DataLens
          </h2>
          <p className="mt-2 text-sm text-slate-600 max-w-xl mx-auto">
            Your React frontend skeleton is running. Next, we will build{" "}
            <span className="font-medium text-indigo-600">
              Feature 1: CSV Upload &amp; Validation
            </span>{" "}
            right here!
          </p>
        </div>
      </main>
    </div>
  );
}
