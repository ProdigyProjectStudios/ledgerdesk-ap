"""Compact latent-semantic retrieval trained only on the supplied inbox."""

import base64
import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize
from threadpoolctl import threadpool_limits


def packed(matrix):
    return base64.b64encode(
        np.round(np.clip(matrix, -1, 1) * 127).astype("int8").tobytes()
    ).decode("ascii")


def semantic_index(rows):
    if len(rows) < 12:
        return None
    texts = [
        " ".join([r["subject"]] * 2 + [r["vendor"], r["quote"], r["type"]])
        for r in rows
    ]
    vocab = TfidfVectorizer(
        max_features=6500,
        stop_words="english",
        min_df=2,
        sublinear_tf=True,
        token_pattern=r"(?u)\b[a-zA-Z][a-zA-Z0-9]{2,}\b",
    )
    with threadpool_limits(2):
        vectors = vocab.fit_transform(texts)
        dim = min(48, min(vectors.shape) - 1)
        if dim < 2:
            return None
        model = TruncatedSVD(n_components=dim, random_state=42, n_iter=6)
        documents = normalize(model.fit_transform(vectors))
        terms = model.components_.T
        # One global scale retains relative term weights when projecting a query.
        maximum = float(np.max(np.abs(terms))) or 1
        return {
            "dim": dim,
            "words": vocab.get_feature_names_out().tolist(),
            "idf": np.round(vocab.idf_, 2).tolist(),
            "terms": packed(terms / maximum),
            "docs": packed(documents),
        }
