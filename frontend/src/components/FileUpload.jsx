import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  UploadCloud,
} from "lucide-react";
import { uploadDataset } from "../services/api";

const MAX_CLIENT_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export default function FileUpload({ dataset, onUploadSuccess, onReset }) {
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function processFile(file) {
    if (!file) return;

    setErrorMessage("");

    // Quick client-side checks before sending over the network
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setErrorMessage("Invalid file type. Please select a .csv file.");
      return;
    }
    if (file.size === 0) {
      setErrorMessage("The selected CSV file is empty.");
      return;
    }
    if (file.size > MAX_CLIENT_SIZE_BYTES) {
      setErrorMessage("File exceeds the 20 MB limit. Please upload a smaller CSV.");
      return;
    }

    setIsUploading(true);
    try {
      const metadata = await uploadDataset(file);
      onUploadSuccess(metadata);
    } catch (err) {
      setErrorMessage(err.message || "Could not upload the CSV file.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0];
    processFile(file);
  }

  function handleDragOver(event) {
    event.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(event) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    processFile(file);
  }

  // If a dataset is already uploaded, show its summary card
  if (dataset) {
    return (
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-semibold text-slate-900">
                  {dataset.filename}
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Validated
                </span>
              </div>
              <p className="text-sm text-slate-600 mt-1">
                Size: <span className="font-medium">{dataset.file_size_label}</span>{" "}
                • Rows: <span className="font-medium">{dataset.rows}</span>{" "}
                • Columns: <span className="font-medium">{dataset.columns}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            Upload Another CSV
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
      <div className="max-w-xl mx-auto text-center">
        <h2 className="text-xl font-semibold text-slate-900">
          Upload Your CSV Dataset
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Your original file stays untouched. DataLens creates a safe working copy
          for analysis and user-approved cleaning.
        </p>

        {/* Drag and Drop Area */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !isUploading && fileInputRef.current?.click()}
          className={`mt-6 border-2 border-dashed rounded-2xl p-10 transition cursor-pointer ${
            isDragging
              ? "border-indigo-500 bg-indigo-50/70"
              : "border-slate-300 hover:border-indigo-400 hover:bg-slate-50"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-col items-center gap-3">
            <div className="h-12 w-12 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
              {isUploading ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <UploadCloud className="h-6 w-6" />
              )}
            </div>

            {isUploading ? (
              <p className="text-sm font-medium text-indigo-700">
                Validating and parsing your CSV...
              </p>
            ) : (
              <>
                <p className="text-sm font-medium text-slate-800">
                  Drag and drop your <span className="text-indigo-600">.csv</span>{" "}
                  file here, or{" "}
                  <span className="text-indigo-600 underline">browse</span>
                </p>
                <p className="text-xs text-slate-500">
                  CSV files only • Maximum size 20 MB
                </p>
              </>
            )}
          </div>
        </div>

        {/* Validation Error Alert */}
        {errorMessage && (
          <div className="mt-4 flex items-start gap-2.5 text-left rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>
    </section>
  );
}
