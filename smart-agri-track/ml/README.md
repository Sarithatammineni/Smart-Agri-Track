# Crop recommendation service

FastAPI service that serves the trained crop classifier to the Node backend. It never touches the
database; it validates inputs, runs the model and returns ranked candidates with supporting
information.

## Dataset

- **Name:** Crop Recommendation Dataset - Kaggle `atharvaingle/crop-recommendation-dataset`.
- **Source:** <https://www.kaggle.com/datasets/atharvaingle/crop-recommendation-dataset>
- **Vendored copy:** `data/crop_recommendation.csv` (2,200 rows, 22 balanced classes, features
  `N, P, K, temperature, humidity, ph, rainfall`). Committed so training is reproducible offline.
- The CSV was obtained from a public mirror of the same dataset. No values were altered.

## Commands (run from the repository root)

```bash
pip install -r ml/requirements.txt
python ml/train/train.py                 # trains, evaluates, writes ml/artifacts/*
python -m pytest ml/tests -q             # 10 API/prediction tests
uvicorn app.main:app --app-dir ml --port 8001
```

Health: `GET http://127.0.0.1:8001/health` → `{"status":"ok","modelReady":true}`.
Prediction: `POST /predict` with the seven required numeric features (extra fields are rejected).

## Model

Selected by 5-fold CV macro F1 on the training split: Random Forest (200 trees) beat Extra Trees,
Gradient Boosting, Decision Tree, Logistic Regression and KNN.

Held-out test results (440 rows, stratified 80/20 split made before any fitting):

| Metric | Value |
|---|---|
| Accuracy | 0.9932 |
| Macro precision | 0.9935 |
| Macro recall | 0.9932 |
| Macro F1 | 0.9932 |

Per-class report, confusion matrix, feature importances and dataset ranges are stored in
`artifacts/model_metadata.json` and served through `GET /api/soil/model-info`.

## Limitations

- 22 classes on a clean, partly synthetic dataset with 100 rows per crop - the near-perfect score
  measures dataset separability, not field accuracy.
- Regional climate, season, irrigation method, variety and pest pressure are not features.
- Confidence is the model's probability for a label; it is not a yield or profit forecast.
