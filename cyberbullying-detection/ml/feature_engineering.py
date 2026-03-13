from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

import numpy as np
import torch
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from transformers import AutoModel, AutoTokenizer


_EMBEDDER_CACHE: dict[tuple[str, str, int], "BertEmbedder"] = {}


@dataclass
class BertEmbeddingConfig:
    model_name: str = "bert-base-uncased"
    batch_size: int = 16
    max_length: int = 128
    device: str = "cuda" if torch.cuda.is_available() else "cpu"


def build_random_forest_pipeline(random_state: int = 42) -> Pipeline:
    return Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    ngram_range=(1, 2),
                    max_features=120000,
                    min_df=2,
                    sublinear_tf=True,
                    strip_accents="unicode",
                ),
            ),
            (
                "rf",
                RandomForestClassifier(
                    n_estimators=400,
                    max_depth=None,
                    min_samples_leaf=2,
                    class_weight="balanced_subsample",
                    n_jobs=-1,
                    random_state=random_state,
                ),
            ),
        ]
    )


def _mean_pool(last_hidden_state: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
    mask = attention_mask.unsqueeze(-1).expand(last_hidden_state.size()).float()
    masked = last_hidden_state * mask
    summed = torch.sum(masked, dim=1)
    counted = torch.clamp(mask.sum(dim=1), min=1e-9)
    return summed / counted


class BertEmbedder:
    def __init__(self, config: BertEmbeddingConfig | None = None):
        self.config = config or BertEmbeddingConfig()
        self.tokenizer = AutoTokenizer.from_pretrained(self.config.model_name)
        self.model = AutoModel.from_pretrained(self.config.model_name)
        self.model.to(self.config.device)
        self.model.eval()

    def embed(self, texts: Iterable[str]) -> np.ndarray:
        text_list = [str(t) for t in texts]
        vectors: list[np.ndarray] = []

        with torch.no_grad():
            for start in range(0, len(text_list), self.config.batch_size):
                batch = text_list[start : start + self.config.batch_size]
                enc = self.tokenizer(
                    batch,
                    truncation=True,
                    max_length=self.config.max_length,
                    padding=True,
                    return_tensors="pt",
                )
                enc = {k: v.to(self.config.device) for k, v in enc.items()}
                out = self.model(**enc)
                pooled = _mean_pool(out.last_hidden_state, enc["attention_mask"])
                vectors.append(pooled.detach().cpu().numpy())

        return np.vstack(vectors) if vectors else np.zeros((0, 768), dtype=np.float32)


def get_embedder(config: BertEmbeddingConfig | None = None) -> BertEmbedder:
    cfg = config or BertEmbeddingConfig()
    key = (cfg.model_name, cfg.device, cfg.max_length)
    if key not in _EMBEDDER_CACHE:
        _EMBEDDER_CACHE[key] = BertEmbedder(cfg)
    return _EMBEDDER_CACHE[key]


def extract_bert_embeddings(texts: Iterable[str], config: BertEmbeddingConfig | None = None) -> np.ndarray:
    embedder = get_embedder(config)
    return embedder.embed(texts)


def build_bert_top_classifier(random_state: int = 42) -> Pipeline:
    return Pipeline(
        [
            ("scale", StandardScaler()),
            (
                "clf",
                LogisticRegression(
                    class_weight="balanced",
                    max_iter=3000,
                    solver="lbfgs",
                    random_state=random_state,
                ),
            ),
        ]
    )
