from __future__ import annotations

import csv
import email
from email import policy
from email.parser import BytesParser
import os
from pathlib import Path
from typing import Iterable

import pandas as pd


TEXT_COL_CANDIDATES = ["text", "message", "content", "comment", "tweet", "body"]


def _pick_text_column(columns: Iterable[str]) -> str | None:
    lower_map = {str(c).strip().lower(): c for c in columns}
    for candidate in TEXT_COL_CANDIDATES:
        if candidate in lower_map:
            return str(lower_map[candidate])
    return None


def _split_free_text(raw: str) -> list[str]:
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    if len(lines) >= 2:
        return lines

    chunks = [chunk.strip() for chunk in raw.split("\n\n") if chunk.strip()]
    if chunks:
        return chunks

    single = raw.strip()
    return [single] if single else []


def _extract_from_txt(path: str) -> list[str]:
    with open(path, "r", encoding="utf-8", errors="ignore") as fh:
        return _split_free_text(fh.read())


def _extract_from_csv(path: str) -> list[str]:
    frame = pd.read_csv(path)
    text_col = _pick_text_column(frame.columns)
    if text_col is None:
        joined = []
        for _, row in frame.iterrows():
            vals = [str(v).strip() for v in row.tolist() if str(v).strip() and str(v) != "nan"]
            if vals:
                joined.append(" | ".join(vals))
        return joined
    return [str(v).strip() for v in frame[text_col].tolist() if str(v).strip() and str(v) != "nan"]


def _extract_from_excel(path: str) -> list[str]:
    frame = pd.read_excel(path)
    text_col = _pick_text_column(frame.columns)
    if text_col is None:
        joined = []
        for _, row in frame.iterrows():
            vals = [str(v).strip() for v in row.tolist() if str(v).strip() and str(v) != "nan"]
            if vals:
                joined.append(" | ".join(vals))
        return joined
    return [str(v).strip() for v in frame[text_col].tolist() if str(v).strip() and str(v) != "nan"]


def _extract_from_eml(path: str) -> list[str]:
    with open(path, "rb") as fh:
        msg = BytesParser(policy=policy.default).parse(fh)

    text_parts: list[str] = []

    if msg.is_multipart():
        for part in msg.walk():
            if part.get_content_type() == "text/plain":
                content = part.get_content()
                if content:
                    text_parts.append(str(content).strip())
    else:
        content = msg.get_content()
        if content:
            text_parts.append(str(content).strip())

    subject = msg.get("subject")
    if subject:
        text_parts.insert(0, f"Subject: {subject}")

    return [p for p in text_parts if p]


def _extract_from_pdf(path: str) -> list[str]:
    try:
        from pypdf import PdfReader
    except Exception as exc:
        raise RuntimeError("pypdf is required for PDF parsing") from exc

    reader = PdfReader(path)
    parts: list[str] = []
    for page in reader.pages:
        text = page.extract_text() or ""
        if text.strip():
            parts.extend(_split_free_text(text))
    return parts


def _extract_from_docx(path: str) -> list[str]:
    try:
        from docx import Document
    except Exception as exc:
        raise RuntimeError("python-docx is required for DOCX parsing") from exc

    doc = Document(path)
    parts = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
    return parts


def extract_messages_from_file(path: str) -> list[str]:
    ext = Path(path).suffix.lower()

    if ext == ".txt":
        messages = _extract_from_txt(path)
    elif ext == ".csv":
        messages = _extract_from_csv(path)
    elif ext in {".xlsx", ".xls"}:
        messages = _extract_from_excel(path)
    elif ext == ".eml":
        messages = _extract_from_eml(path)
    elif ext == ".pdf":
        messages = _extract_from_pdf(path)
    elif ext == ".docx":
        messages = _extract_from_docx(path)
    else:
        raise ValueError("Unsupported file type. Use .txt, .eml, .pdf, .docx, .csv, .xlsx, or .xls")

    clean = [m.strip() for m in messages if m and str(m).strip()]
    if not clean:
        raise ValueError("No readable text found in uploaded file")
    return clean
