from flask import Flask, jsonify, request
from flask_cors import CORS

from services.dataset_service import (
    MAX_FILE_SIZE_BYTES,
    UploadValidationError,
    validate_and_save_upload,
)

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


if __name__ == "__main__":
    # Run the development server on port 5000
    app.run(host="127.0.0.1", port=5000, debug=True)
