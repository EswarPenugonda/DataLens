import re

import numpy as np
import pandas as pd

# Common placeholder / sentinel strings that should not be recommended as valid mode fills
PLACEHOLDER_TOKENS = {
    "unknown",
    "unk",
    "n/a",
    "na",
    "none",
    "null",
    "nil",
    "nan",
    "-",
    "--",
    "not_an_email",
    "not-a-date",
    "not a date",
    "invalid",
    "missing",
    "tbd",
    "free",
    "12345",
}

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_SHAPE_REGEX = re.compile(r"^\+?\d[\d\s\-().]{6,18}\d$")
SMART_NUMBER_REGEX = re.compile(
    r"^\s*[₹$€£¥]?\s*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[+-]?\.\d+)\s*(?:%|[a-zA-Z]{1,12})?\s*$"
)

_UNITS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4,
    "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
}
_TENS = {
    "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50,
    "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}
_SCALES = {"hundred": 100, "thousand": 1000, "million": 1_000_000}


def map_unique(series: pd.Series, func) -> pd.Series:
    """Apply a pure function over unique values first for fast performance on large CSVs."""
    unique_vals = series.unique()
    lookup = {val: func(val) for val in unique_vals}
    return series.map(lookup)


def parse_number_words(text: str) -> float | None:
    """Convert English number words (e.g. 'ten', 'three hundred') into a float."""
    cleaned = re.sub(r"[-]+", " ", text.strip().lower())
    cleaned = re.sub(r"\band\b", " ", cleaned)
    tokens = [t for t in cleaned.split() if t]
    if not tokens:
        return None

    sign = 1
    if tokens[0] in ("minus", "negative"):
        sign = -1
        tokens = tokens[1:]
        if not tokens:
            return None

    total = 0
    current = 0
    for token in tokens:
        if token in _UNITS:
            current += _UNITS[token]
        elif token in _TENS:
            current += _TENS[token]
        elif token == "hundred":
            current = (current or 1) * 100
        elif token in ("thousand", "million"):
            scale = _SCALES[token]
            total += (current or 1) * scale
            current = 0
        else:
            return None

    return float(sign * (total + current))


def parse_smart_number(value) -> float | None:
    """Parse plain numbers, English number words, currency/commas, percentages, and unit suffixes."""
    if value is None:
        return None
    if isinstance(value, (int, float, np.integer, np.floating)):
        num = float(value)
        return None if (np.isnan(num) or np.isinf(num)) else num

    text = str(value).strip()
    if not text:
        return None

    # Avoid misclassifying phone numbers (+91-...), emails, or dates (2024-01-01, 29/12/2025)
    if "@" in text:
        return None
    if text.startswith("+") and sum(ch.isdigit() for ch in text) >= 7:
        return None
    if text.count("-") >= 2 or text.count("/") >= 1 or text.count(":") >= 1:
        return None

    # 1. Try English number words (e.g. "ten", "three hundred")
    word_num = parse_number_words(text)
    if word_num is not None:
        return word_num

    # 2. Try numeric value with optional currency, commas, %, or single unit word
    match = SMART_NUMBER_REGEX.match(text)
    if match:
        numeric_part = match.group(1).replace(",", "")
        try:
            return float(numeric_part)
        except ValueError:
            return None

    return None


def is_plain_numeric_str(text: str) -> bool:
    """Return True only if text is already a plain number (no words/currency/units)."""
    try:
        float(text.strip())
        return True
    except ValueError:
        return False


def normalize_phone_value(value, mode: str = "last10"):
    """Normalize phone strings into clean digits without losing leading zeros or turning into float."""
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return np.nan
    text = str(value).strip()
    if not text:
        return np.nan

    digits = re.sub(r"\D", "", text)
    if not digits:
        return np.nan

    if mode == "last10":
        if len(digits) < 7:
            return np.nan
        return digits[-10:] if len(digits) > 10 else digits

    if mode == "all_digits":
        return digits

    return digits


def detect_semantic_role(col_name: str, non_blank_series: pd.Series) -> str | None:
    """Detect whether a column represents 'phone', 'email', or 'identifier' rather than a math metric."""
    if non_blank_series.empty:
        return None

    sample = non_blank_series.astype(str).str.strip().head(500)
    lower_name = col_name.strip().lower()

    # Email detection
    at_ratio = float(sample.str.contains("@", regex=False).mean())
    if at_ratio >= 0.40 or ("email" in lower_name and at_ratio > 0.05):
        return "email"

    # Phone detection: formatted phones (+91-..., (040)...) or 9-15 digit contact strings
    has_phone_punct = sample.str.contains(r"[+\-()]", regex=True) & sample.str.match(PHONE_SHAPE_REGEX)
    digits_len = sample.str.replace(r"\D", "", regex=True).str.len()
    long_digits_ratio = float((digits_len >= 9).mean())

    if float(has_phone_punct.mean()) >= 0.12:
        return "phone"
    if long_digits_ratio >= 0.30 and (
        any(k in lower_name for k in ("phone", "mobile", "contact", "tel", "cell"))
        or float(digits_len.mean()) >= 8.5
    ):
        return "phone"

    # Record/Order ID detection (high uniqueness + alphanumeric prefix like ORD-100000)
    if (
        any(k in lower_name for k in ("id", "code", "sku", "uuid"))
        and non_blank_series.nunique() / max(1, len(non_blank_series)) >= 0.90
        and sample.str.contains(r"[A-Za-z]", regex=True).mean() >= 0.50
    ):
        return "identifier"

    return None


def pick_clean_mode(series: pd.Series, normalize_case: bool = False):
    """Return the most frequent non-placeholder value, or None if only junk tokens exist."""
    cleaned = series.dropna().astype(str).str.strip()
    cleaned = cleaned[cleaned != ""]
    if cleaned.empty:
        return None

    if normalize_case:
        cleaned = cleaned.str.title()

    valid = cleaned[~cleaned.str.lower().isin(PLACEHOLDER_TOKENS)]
    if valid.empty:
        return None
    return valid.mode().iloc[0]
