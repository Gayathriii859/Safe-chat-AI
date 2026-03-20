"""
Advanced Text Preprocessing Module - Integrated Cyberbullying Detection + Toxicity
Combines best practices from cyberbullying-detection and backend ML modules
"""

import json
import os
import re
from typing import Iterable, Tuple

import pandas as pd

try:
    import nltk
    from nltk.corpus import stopwords
    from nltk.stem import WordNetLemmatizer
except Exception:
    nltk = None
    stopwords = None
    WordNetLemmatizer = None

# Regex patterns for text cleaning
RE_URL = re.compile(r"https?://\S+|www\.\S+", re.I)
RE_USER = re.compile(r"@\w+")
RE_HTML = re.compile(r"<[^>]+>")
RE_REPEAT = re.compile(r"(.)\1{2,}")
RE_TOKEN = re.compile(r"[a-z0-9']+")

# Fallback stopwords (for environments without NLTK data)
_FALLBACK_STOPWORDS = {
    "a", "an", "the", "and", "or", "is", "are", "was", "were", "be", "been", "to", "of", "in", "on", "at", "for",
    "from", "with", "without", "that", "this", "it", "its", "as", "by", "about", "into", "over", "under", "after",
    "before", "you", "your", "yours", "i", "me", "my", "we", "our", "ours", "they", "them", "their", "theirs",
}

# Toxic words/phrases for detection
TOXIC_KEYWORDS = {
    "useless", "idiot", "stupid", "ugly", "worthless", "pathetic",
    "loser", "dumbass", "moron", "scum", "trash", "hate", "kill",
    "die", "suicide", "bullying", "harassment", "racist", "sexist",
    "homophobic", "transphobic", "retard", "fat", "disgusting"
}

_NLP_READY = False
_STOPWORDS = set(_FALLBACK_STOPWORDS)
_LEMMATIZER = None


def _ensure_nlp_resources() -> None:
    """Initialize NLTK resources (stopwords, wordnet, etc.)"""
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
    else:
        _STOPWORDS = set(_FALLBACK_STOPWORDS)
        _LEMMATIZER = None

    _NLP_READY = True


def clean_text(text: str) -> str:
    """
    Advanced text cleaning pipeline combining multiple techniques.
    
    Args:
        text: Raw input text
        
    Returns:
        Cleaned and processed text
    """
    _ensure_nlp_resources()

    value = str(text or "")
    
    # Remove HTML tags
    value = RE_HTML.sub(" ", value)
    
    # Remove URLs
    value = RE_URL.sub(" ", value)
    
    # Replace mentions with token
    value = RE_USER.sub(" @user ", value)
    
    # Lowercase and strip
    value = value.lower().strip()
    
    # Reduce repeated characters (e.g., "heyyy" -> "heyy")
    value = RE_REPEAT.sub(r"\1\1", value)
    
    # Remove special characters except important punctuation
    value = re.sub(r"[^a-z0-9\s!?.,']", " ", value)
    
    # Normalize whitespace
    value = re.sub(r"\s+", " ", value)

    # Tokenize and filter
    tokens = RE_TOKEN.findall(value)
    tokens = [tok for tok in tokens if tok not in _STOPWORDS]
    
    # Lemmatization
    if _LEMMATIZER is not None:
        tokens = [_LEMMATIZER.lemmatize(tok) for tok in tokens]

    return " ".join(tokens).strip()


def extract_toxic_words(text: str) -> list:
    """
    Extract detected toxic/abusive words from text.
    
    Args:
        text: Input text
        
    Returns:
        List of toxic words found
    """
    tokens = text.lower().split()
    toxic_words = [word for word in tokens if word in TOXIC_KEYWORDS]
    return list(set(toxic_words))


def normalize_label(label) -> int:
    """
    Flexible label normalization supporting multiple formats.
    
    Args:
        label: Label in any format (bool, int, float, str)
        
    Returns:
        Normalized binary label (0 or 1)
        
    Raises:
        ValueError: If label format not recognized
    """
    # Boolean
    if isinstance(label, bool):
        return int(label)
    
    # Numeric
    if isinstance(label, (int, float)) and not pd.isna(label):
        if int(label) in (0, 1):
            return int(label)
        if int(label) == 2:  # Common 3-class to binary
            return 0
    
    # String
    if isinstance(label, str):
        norm = label.strip().lower()
        
        # Bullying/toxic indicators
        bully_vals = {
            "1", "true", "yes", "toxic", "bullying", "cyberbullying",
            "abusive", "hate", "offensive", "sexism", "racism", "harassment"
        }
        
        # Non-bullying indicators
        clean_vals = {
            "0", "false", "no", "none", "clean", "normal",
            "non-bullying", "non_bullying", "safe"
        }
        
        if norm in bully_vals:
            return 1
        if norm in clean_vals:
            return 0
    
    raise ValueError(f"Unsupported label value: {label}")


def _read_file(path: str) -> pd.DataFrame:
    """
    Read CSV, Excel, JSON, or JSONL files.
    
    Args:
        path: File path
        
    Returns:
        DataFrame with file contents
        
    Raises:
        ValueError: If format not supported
    """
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
    """
    Find first matching column name from candidates (case-insensitive).
    
    Args:
        columns: Available column names
        candidates: Candidate names to search for
        
    Returns:
        First matching column name
        
    Raises:
        ValueError: If no candidate found
    """
    lower_map = {str(c).strip().lower(): c for c in columns}
    for candidate in candidates:
        if candidate in lower_map:
            return lower_map[candidate]
    raise ValueError(f"None of expected columns found: {candidates}")


def load_and_prepare_dataset(path: str, cleanup_duplicates: bool = True) -> pd.DataFrame:
    """
    Load dataset from file and prepare it for ML training.
    
    Handles:
    - Multiple file formats
    - Flexible column naming
    - Label normalization
    - Text cleaning
    - Duplicate removal
    - Minimum length filtering
    
    Args:
        path: File path to dataset
        cleanup_duplicates: Whether to remove duplicate texts
        
    Returns:
        Prepared DataFrame with 'text' and 'label' columns
    """
    # Load file
    df = _read_file(path)
    
    # Find text and label columns
    text_col = _pick_col(df.columns, ["text", "message", "content", "comment", "tweet"])
    label_col = _pick_col(df.columns, ["label", "class", "annotation", "oh_label", "target"])

    # Create output frame
    out = pd.DataFrame({
        "text": df[text_col].astype(str),
        "label": df[label_col]
    })
    
    # Remove nulls
    out = out.dropna(subset=["text", "label"]).copy()
    
    # Clean text
    out["text"] = out["text"].map(clean_text)
    
    # Filter minimum length
    out = out[out["text"].str.len() >= 3]
    
    # Normalize labels
    out["label"] = out["label"].map(normalize_label)
    
    # Remove duplicates
    if cleanup_duplicates:
        out = out.drop_duplicates(subset=["text"])
    
    return out.reset_index(drop=True)


def prepare_multiple_datasets(paths: list[str]) -> pd.DataFrame:
    """
    Load and combine multiple datasets.
    
    Args:
        paths: List of file paths
        
    Returns:
        Combined DataFrame with duplicates removed across all files
    """
    dfs = []
    for path in paths:
        try:
            df = load_and_prepare_dataset(path, cleanup_duplicates=False)
            dfs.append(df)
            print(f"[OK] Loaded {path}: {len(df)} samples")
        except Exception as e:
            print(f"[ERR] Error loading {path}: {e}")
    
    if not dfs:
        raise ValueError("No datasets loaded successfully")
    
    # Combine and remove global duplicates
    combined = pd.concat(dfs, ignore_index=True)
    combined = combined.drop_duplicates(subset=["text"])
    
    print(f"\n[OK] Combined {len(dfs)} datasets: {len(combined)} total unique samples")
    
    return combined.reset_index(drop=True)


def preprocess_text(text: str) -> Tuple[str, list]:
    """
    Preprocess text and extract toxic indicators.
    
    Returns:
        Tuple of (cleaned_text, toxic_words_list)
    """
    cleaned = clean_text(text)
    toxic = extract_toxic_words(text)
    return cleaned, toxic
