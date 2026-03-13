import json
import os
import re
from typing import Iterable

import pandas as pd

try:
    import nltk
    from nltk.corpus import stopwords
    from nltk.stem import WordNetLemmatizer
except Exception:  # pragma: no cover - optional dependency fallback
    nltk = None
    stopwords = None
    WordNetLemmatizer = None

RE_URL = re.compile(r"https?://\S+|www\.\S+", re.I)
RE_USER = re.compile(r"@\w+")
RE_HTML = re.compile(r"<[^>]+>")
RE_REPEAT = re.compile(r"(.)\1{2,}")
RE_TOKEN = re.compile(r"[a-z0-9']+")


_NLP_READY = False
_FALLBACK_STOPWORDS = {
    "a", "an", "the", "and", "or", "is", "are", "was", "were", "be", "been", "to", "of", "in", "on", "at", "for",
    "from", "with", "without", "that", "this", "it", "its", "as", "by", "about", "into", "over", "under", "after",
    "before", "you", "your", "yours", "i", "me", "my", "we", "our", "ours", "they", "them", "their", "theirs",
}
_STOPWORDS = set(_FALLBACK_STOPWORDS)
_LEMMATIZER = None


def _ensure_nlp_resources() -> None:
    global _NLP_READY, _STOPWORDS, _LEMMATIZER
    if _NLP_READY:
        return

    if nltk is not None and stopwords is not None and WordNetLemmatizer is not None:
        try:
            nltk.data.find("corpora/stopwords")
        except LookupError:
            nltk.download("stopwords", quiet=True)
        try:
            nltk.data.find("corpora/wordnet")
        except LookupError:
            nltk.download("wordnet", quiet=True)

        try:
            _STOPWORDS = set(stopwords.words("english"))
            _LEMMATIZER = WordNetLemmatizer()
        except Exception:
            _STOPWORDS = set(_FALLBACK_STOPWORDS)
            _LEMMATIZER = None

    _NLP_READY = True


def clean_text(text: str) -> str:
    _ensure_nlp_resources()

    value = str(text or "")
    value = RE_HTML.sub(" ", value)
    value = RE_URL.sub(" ", value)
    value = RE_USER.sub(" @user ", value)
    value = value.lower().strip()
    value = RE_REPEAT.sub(r"\1\1", value)
    value = re.sub(r"[^a-z0-9\s!?.,']", " ", value)
    value = re.sub(r"\s+", " ", value)

    tokens = RE_TOKEN.findall(value)
    tokens = [tok for tok in tokens if tok not in _STOPWORDS]
    if _LEMMATIZER is not None:
        tokens = [_LEMMATIZER.lemmatize(tok) for tok in tokens]

    return " ".join(tokens).strip()


def normalize_label(label) -> int:
    if isinstance(label, bool):
        return int(label)
    if isinstance(label, (int, float)) and not pd.isna(label):
        if int(label) in (0, 1):
            return int(label)
        if int(label) == 2:
            return 0
    if isinstance(label, str):
        norm = label.strip().lower()
        bully_vals = {
            "1",
            "true",
            "yes",
            "toxic",
            "bullying",
            "cyberbullying",
            "abusive",
            "hate",
            "offensive",
            "sexism",
            "racism",
        }
        clean_vals = {"0", "false", "no", "none", "clean", "normal", "non-bullying", "safe"}
        if norm in bully_vals:
            return 1
        if norm in clean_vals:
            return 0
    raise ValueError(f"Unsupported label value: {label}")


def _read_file(path: str) -> pd.DataFrame:
    ext = os.path.splitext(path)[1].lower()
    if ext == ".csv":
        return pd.read_csv(path)
    if ext in {".xlsx", ".xls"}:
        return pd.read_excel(path)
    if ext in {".json", ".jsonl"}:
        with open(path, "r", encoding="utf-8") as fh:
            if ext == ".jsonl":
                rows = [json.loads(line) for line in fh if line.strip()]
                return pd.DataFrame(rows)
            payload = json.load(fh)
            if isinstance(payload, list):
                return pd.DataFrame(payload)
            if isinstance(payload, dict) and "data" in payload and isinstance(payload["data"], list):
                return pd.DataFrame(payload["data"])
            return pd.DataFrame([payload])
    raise ValueError("Supported formats are CSV, Excel, JSON, JSONL")


def _pick_col(columns: Iterable[str], candidates: list[str]) -> str:
    lower_map = {str(c).strip().lower(): c for c in columns}
    for candidate in candidates:
        if candidate in lower_map:
            return lower_map[candidate]
    raise ValueError(f"None of expected columns found: {candidates}")


def load_and_prepare_dataset(path: str) -> pd.DataFrame:
    df = _read_file(path)
    text_col = _pick_col(df.columns, ["text", "message", "content", "comment", "tweet"])
    label_col = _pick_col(df.columns, ["label", "class", "annotation", "oh_label", "target"])

    out = pd.DataFrame({"text": df[text_col].astype(str), "label": df[label_col]})
    out = out.dropna(subset=["text", "label"]).copy()
    out["text"] = out["text"].map(clean_text)
    out = out[out["text"].str.len() >= 3]
    out["label"] = out["label"].map(normalize_label)
    out = out.drop_duplicates(subset=["text"])
    return out.reset_index(drop=True)
