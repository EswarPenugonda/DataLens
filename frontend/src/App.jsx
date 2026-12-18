import { useEffect, useState } from "react";
import { analyzeDataset, checkHealth } from "./services/api";
import FileUpload from "./components/FileUpload";
import DatasetPreview from "./components/DatasetPreview";
import QualityAnalysis from "./components/QualityAnalysis";
import QualityDashboard from "./components/QualityDashboard";
import CleaningSuggestions from "./components/CleaningSuggestions";
import BeforeAfterCompare from "./components/BeforeAfterCompare";

export default function App() {
  const [backendStatus, setBackendStatus] = useState({
    loading: true,
    ok: false,
    message: "Checking backend connection...",
  });
  const [dataset, setDataset] = useState(null);
  const [activeTab, setActiveTab] = useState("preview");
  const [analysisReport, setAnalysisReport] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState("");
  const [dataVersionKey, setDataVersionKey] = useState(0);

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

  async function runAnalysis(sessionId, context = null) {
    setAnalysisLoading(true);
    setAnalysisError("");
    try {
      const report = await analyzeDataset(sessionId, { context });
      setAnalysisReport(report);
    } catch (err) {
      setAnalysisError(err.message || "Failed to analyze dataset.");
    } finally {
      setAnalysisLoading(false);
    }
  }

  function handleUploadSuccess(meta) {
    setDataset(meta);
    setActiveTab("preview");
    setAnalysisReport(null);
    runAnalysis(meta.session_id);
  }

  function handleReset() {
    setDataset(null);
    setAnalysisReport(null);
    setAnalysisError("");
    setDataVersionKey(0);
    setActiveTab("preview");
  }

  async function handleDataMutated(comparison, nextTab = "compare") {
    if (comparison?.metrics) {
      setDataset((prev) =>
        prev
          ? {
              ...prev,
              rows: comparison.metrics.rows.after,
              columns: comparison.metrics.columns.after,
            }
          : prev
      );
    }
    setDataVersionKey((k) => k + 1);
    if (dataset?.session_id) {
      await runAnalysis(dataset.session_id);
    }
    if (nextTab) {
      setActiveTab(nextTab);
    }
  }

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

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-6">
        <FileUpload
          dataset={dataset}
          onUploadSuccess={handleUploadSuccess}
          onReset={handleReset}
        />

        {dataset && (
          <div className="space-y-6">
            {/* Step-by-Step Workflow Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
              <button
                type="button"
                onClick={() => setActiveTab("preview")}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                  activeTab === "preview"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                1. Preview &amp; Explore
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("analysis")}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                  activeTab === "analysis"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                2. Quality Analysis
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("dashboard")}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                  activeTab === "dashboard"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                3. Visual Dashboard
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("suggestions")}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                  activeTab === "suggestions"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                4. Cleaning Suggestions
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("compare")}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                  activeTab === "compare"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                5. Before &amp; After
              </button>
            </div>

            {activeTab === "preview" && (
              <DatasetPreview
                sessionId={dataset.session_id}
                key={`preview-${dataset.session_id}-${dataVersionKey}`}
              />
            )}

            {activeTab === "analysis" && (
              <QualityAnalysis
                report={analysisReport}
                loading={analysisLoading}
                error={analysisError}
                onApplyContext={(context) =>
                  runAnalysis(dataset.session_id, context)
                }
              />
            )}

            {activeTab === "dashboard" && (
              <QualityDashboard
                sessionId={dataset.session_id}
                report={analysisReport}
              />
            )}

            {activeTab === "suggestions" && (
              <CleaningSuggestions
                sessionId={dataset.session_id}
                refreshKey={analysisReport}
                columns={analysisReport?.columns || []}
                onCleaningApplied={(comp) => handleDataMutated(comp, "compare")}
              />
            )}

            {activeTab === "compare" && (
              <BeforeAfterCompare
                sessionId={dataset.session_id}
                refreshKey={dataVersionKey}
                onResetComplete={(comp) => handleDataMutated(comp, "preview")}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
