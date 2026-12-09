import io
import json
import re
import uuid
from pathlib import Path

import pandas as pd

MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024  # 20 MB safety limit
UPLOAD_ROOT = Path(__file__).resolve().parent.parent / "uploads"
SESSION_ID_PATTERN = re.compile(r"^[a-f0-9]{12}$")


class UploadValidationError(Exception):
    """Raised when an uploaded CSV fails validation."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def format_file_size(size_bytes: int) -> str:
    """Convert raw byte count into a human-readable string."""
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / (1024 * 1024):.2f} MB"


def _decode_and_parse_csv(raw_bytes: bytes) -> tuple[pd.DataFrame, str]:
    """Decode CSV bytes (trying UTF-8 variants first, then Latin-1) and parse with Pandas."""
    last_decode_error = None
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            text_stream = io.StringIO(raw_bytes.decode(encoding))
            df = pd.read_csv(text_stream)
            return df, encoding
        except UnicodeDecodeError as exc:
            last_decode_error = exc
        except pd.errors.EmptyDataError as exc:
            raise UploadValidationError(
                "The CSV file has no readable columns or data.", 400
            ) from exc
        except pd.errors.ParserError as exc:
            raise UploadValidationError(
                "The CSV file is malformed or corrupted and could not be parsed.", 400
            ) from exc

    raise UploadValidationError(
        "Could not decode the file text. Please upload a valid UTF-8 or Latin-1 CSV.",
        400,
    ) from last_decode_error


def validate_and_save_upload(file_storage) -> dict:
    """Validate an uploaded CSV and store untouched original + working copies."""
    if file_storage is None or not file_storage.filename:
        raise UploadValidationError("Please select a CSV file to upload.", 400)

    original_filename = Path(file_storage.filename).name
    if not original_filename.lower().endswith(".csv"):
        raise UploadValidationError(
            "Invalid file type. Only .csv files are supported.", 400
        )

    raw_bytes = file_storage.read()
    file_size = len(raw_bytes)

    if file_size == 0:
        raise UploadValidationError("The uploaded CSV file is empty.", 400)

    if file_size > MAX_FILE_SIZE_BYTES:
        raise UploadValidationError(
            f"File size exceeds the {format_file_size(MAX_FILE_SIZE_BYTES)} limit.",
            413,
        )

    df, encoding = _decode_and_parse_csv(raw_bytes)

    if len(df.columns) == 0:
        raise UploadValidationError("No columns were found in the CSV file.", 400)

    if len(df) == 0:
        raise UploadValidationError(
            "The CSV file contains column headers but no data rows.", 400
        )

    session_id = uuid.uuid4().hex[:12]
    session_dir = UPLOAD_ROOT / session_id
    session_dir.mkdir(parents=True, exist_ok=True)

    # Preserve the original file untouched; all future cleaning edits working.csv
    (session_dir / "original.csv").write_bytes(raw_bytes)
    (session_dir / "working.csv").write_bytes(raw_bytes)

    metadata = {
        "session_id": session_id,
        "filename": original_filename,
        "file_size_bytes": file_size,
        "file_size_label": format_file_size(file_size),
        "encoding": encoding,
        "rows": int(len(df)),
        "columns": int(len(df.columns)),
        "status": "uploaded",
        "message": "Dataset uploaded and validated successfully.",
    }
    (session_dir / "meta.json").write_text(
        json.dumps(metadata, indent=2), encoding="utf-8"
    )

    return metadata


def get_session_dir(session_id: str) -> Path:
    """Return the validated directory for an active upload session."""
    if not SESSION_ID_PATTERN.match(session_id or ""):
        raise UploadValidationError("Invalid dataset session ID.", 400)

    session_dir = UPLOAD_ROOT / session_id
    if not session_dir.exists():
        raise UploadValidationError(
            "Dataset session not found. Please upload your CSV again.", 404
        )
    return session_dir


def load_dataset(session_id: str, version: str = "working") -> tuple[pd.DataFrame, dict]:
    """Load either the 'original' or 'working' CSV copy for a session."""
    if version not in ("original", "working"):
        raise ValueError("version must be 'original' or 'working'")

    session_dir = get_session_dir(session_id)
    metadata = json.loads((session_dir / "meta.json").read_text(encoding="utf-8"))
    csv_path = session_dir / f"{version}.csv"
    df = pd.read_csv(csv_path, encoding=metadata.get("encoding", "utf-8-sig"))
    return df, metadata
