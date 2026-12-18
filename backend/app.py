# app.py --> Backened Server and runs on port 5000
# What connects Frontend and Backend are HTTP API calls 
# (URLs like /api/health, /api/upload, /api/clean), plus CORS(app) inside app.py which gives the browser permission to let React talk to Flask.

from flask import Flask, jsonify, request, send_file
from flask_cors import CORS

from services.analysis_service import analyze_dataset
from services.cleaning_service import (
    apply_cleaning_operations,
    generate_cleaning_suggestions,
    get_before_after_comparison,
    preview_cleaning_operations,
    reset_to_original,
)
from services.dataset_service import (
    MAX_FILE_SIZE_BYTES,
    UploadValidationError,
    validate_and_save_upload,
)
from services.plot_service import generate_statistical_plot, get_plot_options
from services.preview_service import get_dataset_preview

# 1. Create the Flask application instance
app = Flask(__name__) 
app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_SIZE_BYTES + (1024 * 1024)

# 2. Allow requests from our React frontend (which will run on a different port)
CORS(app)
                                                                                        

@app.errorhandler(413)
def handle_file_too_large(_error):
    return (
        jsonify({"error": "File is too large. Maximum allowed CSV size is 20 MB."}),
        413,
    )


# 3. A simple health-check endpoint to verify the backend is alive
@app.route("/api/health", methods=["GET"])
def health_check():
    return jsonify({
        "status": "ok",
        "project": "DataLens",
        "message": "Flask backend is running!",
    })


# 4. Upload and validate a CSV dataset, saving untouched original + working copies
@app.route("/api/upload", methods=["POST"])
def upload_dataset():
    try:
        metadata = validate_and_save_upload(request.files.get("file"))
        return jsonify(metadata), 201
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


# 5. Return paginated dataset preview, inferred column types, and empty row/column checks
@app.route("/api/dataset/<session_id>/preview", methods=["GET"])
def dataset_preview(session_id):
    version = request.args.get("version", "working")
    if version not in ("working", "original"):
        return jsonify({"error": "Invalid version. Use 'working' or 'original'."}), 400

    try:
        page = int(request.args.get("page", 1))
        page_size = int(request.args.get("page_size", 20))
    except ValueError:
        return jsonify({"error": "page and page_size must be integers."}), 400

    try:
        preview = get_dataset_preview(
            session_id=session_id,
            version=version,
            page=page,
            page_size=page_size,
        )
        return jsonify(preview), 200
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


# 6. Run automated data quality analysis (with optional user domain context/rules)
@app.route("/api/dataset/<session_id>/analyze", methods=["GET", "POST"])
def dataset_analyze(session_id):
    version = request.args.get("version", "working")
    if version not in ("working", "original"):
        return jsonify({"error": "Invalid version. Use 'working' or 'original'."}), 400

    context = None
    if request.method == "POST":
        payload = request.get_json(silent=True)
        if payload is not None and not isinstance(payload, dict):
            return jsonify({"error": "Request body must be a JSON object."}), 400
        context = payload.get("context") if payload else None

    try:
        report = analyze_dataset(
            session_id=session_id,
            version=version,
            context=context,
        )
        return jsonify(report), 200
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


# 7. Return available Matplotlib statistical plot options
@app.route("/api/dataset/<session_id>/plots/options", methods=["GET"])
def dataset_plot_options(session_id):
    version = request.args.get("version", "working")
    if version not in ("working", "original"):
        return jsonify({"error": "Invalid version. Use 'working' or 'original'."}), 400

    try:
        options = get_plot_options(session_id=session_id, version=version)
        return jsonify(options), 200
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


# 8. Generate an on-demand Matplotlib statistical plot (histogram, boxplot, heatmap)
@app.route("/api/dataset/<session_id>/plots/<plot_type>", methods=["GET"])
def dataset_plot_image(session_id, plot_type):
    version = request.args.get("version", "working")
    if version not in ("working", "original"):
        return jsonify({"error": "Invalid version. Use 'working' or 'original'."}), 400

    column = request.args.get("column")
    try:
        png_buffer = generate_statistical_plot(
            session_id=session_id,
            plot_type=plot_type,
            column=column,
            version=version,
        )
        response = send_file(png_buffer, mimetype="image/png")
        response.headers["Cache-Control"] = "no-store"
        return response
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


# 9. Generate explainable cleaning suggestions for the working dataset
@app.route("/api/dataset/<session_id>/suggestions", methods=["GET"])
def dataset_suggestions(session_id):
    try:
        suggestions = generate_cleaning_suggestions(session_id=session_id)
        return jsonify(suggestions), 200
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


# 10. Dry-run selected cleaning operations in memory (preview before applying)
@app.route("/api/dataset/<session_id>/preview-clean", methods=["POST"])
def dataset_preview_clean(session_id):
    payload = request.get_json(silent=True) or {}
    operations = payload.get("operations", [])
    try:
        preview = preview_cleaning_operations(
            session_id=session_id,
            operations=operations,
        )
        return jsonify(preview), 200
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


# 11. Apply user-approved cleaning operations to working.csv (preserving original.csv)
@app.route("/api/dataset/<session_id>/clean", methods=["POST"])
def dataset_clean(session_id):
    payload = request.get_json(silent=True) or {}
    operations = payload.get("operations", [])
    try:
        comparison = apply_cleaning_operations(
            session_id=session_id,
            operations=operations,
        )
        return jsonify(comparison), 200
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


# 12. Reset working.csv back to the untouched original.csv
@app.route("/api/dataset/<session_id>/reset", methods=["POST"])
def dataset_reset(session_id):
    try:
        comparison = reset_to_original(session_id=session_id)
        return jsonify(comparison), 200
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


# 13. Compare untouched original.csv against current working.csv
@app.route("/api/dataset/<session_id>/compare", methods=["GET"])
def dataset_compare(session_id):
    try:
        comparison = get_before_after_comparison(session_id=session_id)
        return jsonify(comparison), 200
    except UploadValidationError as exc:
        return jsonify({"error": exc.message}), exc.status_code


if __name__ == "__main__":
    # Run the development server on port 5000
    app.run(host="127.0.0.1", port=5000, debug=True)
