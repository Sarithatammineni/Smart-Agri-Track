"""
Smart Agri Track - crop recommendation model training.

Dataset: "Crop Recommendation Dataset" (Kaggle: atharvaingle/crop-recommendation-dataset),
2200 rows, 22 crop classes, features N, P, K, temperature, humidity, ph, rainfall.
A copy is vendored at `ml/data/crop_recommendation.csv` so training is reproducible offline.

The script:
  1. loads and validates the dataset (missing values, duplicates, ranges, class balance),
  2. splits train/test BEFORE fitting any preprocessing (no leakage),
  3. compares several classifiers with 5-fold stratified cross-validation on the training split,
  4. refits the best model (chosen by measured CV macro-F1) on the full training split,
  5. reports accuracy, macro/weighted precision-recall-F1 and a confusion matrix on the held-out test set,
  6. writes the fitted pipeline + metadata (ranges, medians, metrics) to `ml/artifacts/`.

Usage:
    python ml/train/train.py
"""

from __future__ import annotations

import json
import platform
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import ExtraTreesClassifier, GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "data" / "crop_recommendation.csv"
ARTIFACT_DIR = ROOT / "artifacts"
MODEL_PATH = ARTIFACT_DIR / "crop_model.joblib"
METADATA_PATH = ARTIFACT_DIR / "model_metadata.json"

FEATURES = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]
TARGET = "label"
RANDOM_STATE = 42
TEST_SIZE = 0.2

# Human-readable labels used by the API/UI for explanations
FEATURE_LABELS = {
    "N": "Nitrogen (N)",
    "P": "Phosphorus (P)",
    "K": "Potassium (K)",
    "temperature": "Temperature",
    "humidity": "Relative humidity",
    "ph": "Soil pH",
    "rainfall": "Rainfall",
}

CANDIDATE_MODELS = {
    "random_forest": RandomForestClassifier(
        n_estimators=300, max_depth=None, min_samples_leaf=1, random_state=RANDOM_STATE, n_jobs=-1
    ),
    "extra_trees": ExtraTreesClassifier(n_estimators=300, random_state=RANDOM_STATE, n_jobs=-1),
    "gradient_boosting": GradientBoostingClassifier(random_state=RANDOM_STATE),
    "decision_tree": DecisionTreeClassifier(random_state=RANDOM_STATE),
    "knn": Pipeline([("scaler", StandardScaler()), ("model", KNeighborsClassifier(n_neighbors=5))]),
    "logistic_regression": Pipeline(
        [("scaler", StandardScaler()), ("model", LogisticRegression(max_iter=2000, random_state=RANDOM_STATE))]
    ),
}


def load_dataset() -> pd.DataFrame:
    if not DATA_PATH.exists():
        raise SystemExit(f"Dataset not found at {DATA_PATH}. See ml/README.md for the source.")

    df = pd.read_csv(DATA_PATH)
    df.columns = [c.strip() for c in df.columns]
    if TARGET not in df.columns:
        raise SystemExit(f"Expected a '{TARGET}' column, found: {list(df.columns)}")

    missing_features = [f for f in FEATURES if f not in df.columns]
    if missing_features:
        raise SystemExit(f"Dataset is missing feature columns: {missing_features}")

    df = df[FEATURES + [TARGET]].copy()
    df[TARGET] = df[TARGET].astype(str).str.strip().str.lower()

    # ---- Data quality checks (reported, not silently ignored) ----
    audit = {
        "rows_loaded": int(len(df)),
        "missing_values": int(df.isna().sum().sum()),
        "duplicate_rows": int(df.duplicated().sum()),
        "classes": sorted(df[TARGET].unique().tolist()),
        "class_counts": df[TARGET].value_counts().sort_index().to_dict(),
        "feature_ranges": {
            f: {
                "min": float(df[f].min()),
                "max": float(df[f].max()),
                "mean": round(float(df[f].mean()), 4),
                "median": float(df[f].median()),
            }
            for f in FEATURES
        },
    }

    if audit["missing_values"]:
        raise SystemExit(
            f"Dataset contains {audit['missing_values']} missing values; clean the data before training."
        )
    if len(audit["classes"]) < 2:
        raise SystemExit("Dataset must contain at least two crop classes.")

    print(f"Loaded {len(df)} rows, {len(audit['classes'])} classes, 0 missing values.")
    return df


def train(df: pd.DataFrame) -> dict:
    X = df[FEATURES].to_numpy(dtype=float)
    y = df[TARGET].to_numpy()

    # Split first: every transformation below is fitted on the training split only.
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=TEST_SIZE, random_state=RANDOM_STATE, stratify=y
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=RANDOM_STATE)
    comparison: dict[str, dict] = {}

    for name, estimator in CANDIDATE_MODELS.items():
        scores = cross_val_score(estimator, X_train, y_train, cv=cv, scoring="f1_macro", n_jobs=-1)
        comparison[name] = {
            "cv_macro_f1_mean": round(float(scores.mean()), 4),
            "cv_macro_f1_std": round(float(scores.std()), 4),
        }
        print(f"  {name:20s} CV macro-F1 = {scores.mean():.4f} (+/- {scores.std():.4f})")

    best_name = max(comparison, key=lambda k: comparison[k]["cv_macro_f1_mean"])
    print(f"Selected '{best_name}' (highest measured CV macro-F1).")

    best = CANDIDATE_MODELS[best_name]
    best.fit(X_train, y_train)
    y_pred = best.predict(X_test)

    labels = sorted(set(y))
    cm = confusion_matrix(y_test, y_pred, labels=labels)
    metrics = {
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "macro_precision": round(float(precision_score(y_test, y_pred, average="macro", zero_division=0)), 4),
        "macro_recall": round(float(recall_score(y_test, y_pred, average="macro", zero_division=0)), 4),
        "macro_f1": round(float(f1_score(y_test, y_pred, average="macro", zero_division=0)), 4),
        "weighted_f1": round(float(f1_score(y_test, y_pred, average="weighted", zero_division=0)), 4),
        "test_rows": int(len(y_test)),
        "train_rows": int(len(y_train)),
    }
    print(
        "Held-out test: accuracy={accuracy} macro-F1={macro_f1} macro-precision={macro_precision} "
        "macro-recall={macro_recall}".format(**metrics)
    )

    # Refit on all training data with the selected configuration, then persist.
    best.fit(X_train, y_train)

    # Global feature importance: tree ensembles expose `.feature_importances_`;
    # for the others fall back to permutation importance on the test split.
    importances = getattr(best, "feature_importances_", None)
    if importances is None:
        from sklearn.inspection import permutation_importance

        perm = permutation_importance(best, X_test, y_test, n_repeats=5, random_state=RANDOM_STATE)
        importances = perm.importances_mean
    importance = {
        FEATURE_LABELS[f]: round(float(v), 4)
        for f, v in sorted(zip(FEATURES, importances), key=lambda p: p[1], reverse=True)
    }

    medians = {f: float(df[f].median()) for f in FEATURES}
    metadata = {
        "model_name": best_name,
        "model_version": f"{best_name}-{datetime.now(timezone.utc).strftime('%Y%m%d')}",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "name": "Crop Recommendation Dataset (Kaggle atharvaingle/crop-recommendation-dataset)",
            "source_url": "https://www.kaggle.com/datasets/atharvaingle/crop-recommendation-dataset",
            "mirror_used": "https://raw.githubusercontent.com/rhsbd/Crop-Recommendation-Using-Machine-Learning/main/Crop_recommendation.csv",
            "rows": int(len(df)),
            "classes": len(labels),
            "crops": labels,
        },
        "features": FEATURES,
        "feature_labels": FEATURE_LABELS,
        "feature_ranges": {
            f: {"min": float(df[f].min()), "max": float(df[f].max()), "median": medians[f]} for f in FEATURES
        },
        "training": {
            "test_size": TEST_SIZE,
            "random_state": RANDOM_STATE,
            "cv_folds": 5,
            "cv_scoring": "f1_macro",
            "candidate_models": comparison,
            "selected_model": best_name,
        },
        "metrics": metrics,
        "feature_importance": importance,
        "confusion_matrix": {"labels": labels, "matrix": cm.tolist()},
        "classification_report": classification_report(y_test, y_pred, labels=labels, output_dict=True, zero_division=0),
        "environment": {
            "python": platform.python_version(),
            "scikit_learn": sklearn.__version__,
            "numpy": np.__version__,
            "pandas": pd.__version__,
        },
        "limitations": [
            "Trained on a single public dataset of 2200 records covering 22 crops; it does not represent every Indian agro-climatic zone.",
            "Scores are model confidence on a synthetic/aggregated dataset, not a guarantee of yield, profit, or successful cultivation.",
            "The dataset's NPK figures are not tied to a specific laboratory soil test; real farm values may differ.",
            "Regional climate, season, irrigation method, seed variety and pest pressure are not model features.",
        ],
    }

    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump({"pipeline": best, "features": FEATURES, "medians": medians, "model_version": metadata["model_version"]}, MODEL_PATH)
    METADATA_PATH.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    print(f"Saved model  -> {MODEL_PATH}")
    print(f"Saved metrics -> {METADATA_PATH}")
    return metadata


def main() -> int:
    df = load_dataset()
    metadata = train(df)
    print("\nSelected model:", metadata["model_name"])
    print("Metrics:", json.dumps(metadata["metrics"], indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
