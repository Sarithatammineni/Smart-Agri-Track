"""Model loading, validation metadata and prediction logic for the crop recommender."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np

ARTIFACT_DIR = Path(__file__).resolve().parents[1] / "artifacts"
MODEL_PATH = ARTIFACT_DIR / "crop_model.joblib"
METADATA_PATH = ARTIFACT_DIR / "model_metadata.json"

TOP_K = 3

# Hard input bounds enforced by the API, independent of the training data.
# They are intentionally wider than typical agronomic values but still reject nonsense.
HARD_BOUNDS = {
    "N": (0, 300),
    "P": (0, 300),
    "K": (0, 300),
    "temperature": (-10, 55),
    "humidity": (0, 100),
    "ph": (0, 14),
    "rainfall": (0, 1000),
}


class ModelNotReady(RuntimeError):
    pass


@lru_cache(maxsize=1)
def load_artifacts() -> dict:
    if not MODEL_PATH.exists() or not METADATA_PATH.exists():
        raise ModelNotReady(
            "Model artifacts are missing. Run `python ml/train/train.py` to train and save the model."
        )
    bundle = joblib.load(MODEL_PATH)
    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    return {
        "pipeline": bundle["pipeline"],
        "features": bundle["features"],
        "medians": bundle["medians"],
        "model_version": bundle.get("model_version", metadata["model_version"]),
        "metadata": metadata,
    }


def model_info() -> dict:
    arts = load_artifacts()
    meta = arts["metadata"]
    return {
        "ready": True,
        "modelName": meta["model_name"],
        "modelVersion": arts["model_version"],
        "trainedAt": meta["trained_at"],
        "features": meta["features"],
        "featureLabels": meta["feature_labels"],
        "featureRanges": meta["feature_ranges"],
        "metrics": meta["metrics"],
        "candidateModels": meta["training"]["candidate_models"],
        "featureImportance": meta["feature_importance"],
        "crops": meta["dataset"]["crops"],
        "dataset": meta["dataset"],
        "limitations": meta["limitations"],
        "environment": meta["environment"],
    }


def _candidates(pipeline, row: np.ndarray) -> list[dict]:
    probabilities = pipeline.predict_proba(row.reshape(1, -1))[0]
    classes = pipeline.classes_
    order = np.argsort(probabilities)[::-1][:TOP_K]
    return [
        {"crop": str(classes[i]), "confidence": round(float(probabilities[i]), 4), "rank": rank + 1}
        for rank, i in enumerate(order)
    ]


def _explain(pipeline, features: list[str], medians: dict, row: np.ndarray) -> list[dict]:
    """
    Local sensitivity explanation.

    For the top-ranked crop we report how much the predicted probability drops when a
    feature is replaced by the training median. A large positive drop means the submitted
    value pushed the model *towards* that crop. This is a transparent, model-agnostic
    measure - not a causal claim.
    """
    baseline = pipeline.predict_proba(row.reshape(1, -1))[0]
    top_index = int(np.argmax(baseline))
    base_prob = float(baseline[top_index])

    factors = []
    for i, feature in enumerate(features):
        perturbed = row.copy()
        perturbed[i] = medians[feature]
        prob = float(pipeline.predict_proba(perturbed.reshape(1, -1))[0][top_index])
        factors.append(
            {
                "feature": feature,
                "impact": round(base_prob - prob, 4),
                "value": round(float(row[i]), 4),
                "datasetMedian": round(float(medians[feature]), 4),
            }
        )

    factors.sort(key=lambda f: abs(f["impact"]), reverse=True)
    return factors


def predict(values: dict) -> dict:
    arts = load_artifacts()
    features = arts["features"]
    row = np.array([float(values[f]) for f in features], dtype=float)

    candidates = _candidates(arts["pipeline"], row)
    factors = _explain(arts["pipeline"], features, arts["medians"], row)
    meta = arts["metadata"]

    return {
        "modelName": meta["model_name"],
        "modelVersion": arts["model_version"],
        "candidates": candidates,
        "inputs": {f: float(row[i]) for i, f in enumerate(features)},
        "topFactors": factors,
        "featureImportance": meta["feature_importance"],
        "metrics": meta["metrics"],
        "limitations": meta["limitations"],
        "disclaimer": (
            "Confidence is the model's estimated probability for a crop label on this dataset. "
            "It is not a guarantee of yield, profit, or successful cultivation. Confirm with a "
            "local agricultural extension officer and a soil test before committing a season."
        ),
    }
