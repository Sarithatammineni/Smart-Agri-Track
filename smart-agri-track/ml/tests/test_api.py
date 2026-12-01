"""API tests for the crop recommendation service.

Run from the repository root:
    python -m pytest ml/tests -q
"""

import sys
from pathlib import Path

from fastapi.testclient import TestClient

# Allow running from either the repository root or the ml/ directory.
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ml.app.main import app  # noqa: E402

client = TestClient(app)

VALID = {
    "N": 90,
    "P": 42,
    "K": 43,
    "temperature": 20.88,
    "humidity": 82.0,
    "ph": 6.5,
    "rainfall": 202.94,
}


def test_health_reports_model_ready():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["modelReady"] is True


def test_model_info_exposes_metrics_and_limitations():
    response = client.get("/model-info")
    assert response.status_code == 200
    body = response.json()
    assert body["modelName"] == "random_forest"
    assert body["metrics"]["accuracy"] > 0.9
    assert len(body["limitations"]) >= 3
    assert "rainfall" in body["features"]


def test_valid_prediction_returns_ranked_candidates():
    response = client.post("/predict", json=VALID)
    assert response.status_code == 200
    body = response.json()
    assert [c["rank"] for c in body["candidates"]] == [1, 2, 3]
    confidences = [c["confidence"] for c in body["candidates"]]
    assert confidences == sorted(confidences, reverse=True)
    assert 0 <= confidences[0] <= 1
    # The dataset's rice cluster should dominate these inputs.
    assert body["candidates"][0]["crop"] == "rice"
    assert body["inputs"]["N"] == 90
    assert len(body["topFactors"]) == 7
    assert "not a guarantee" in body["disclaimer"]


def test_explanation_factors_are_sorted_by_impact():
    position = 0
    body = client.post("/predict", json=VALID).json()
    impacts = [abs(f["impact"]) for f in body["topFactors"]]
    assert impacts == sorted(impacts, reverse=True), (impacts, position)


def test_out_of_range_ph_is_rejected():
    response = client.post("/predict", json={**VALID, "ph": 15})
    assert response.status_code == 422


def test_out_of_range_humidity_is_rejected():
    assert client.post("/predict", json={**VALID, "humidity": 120}).status_code == 422


def test_negative_nitrogen_is_rejected():
    assert client.post("/predict", json={**VALID, "N": -1}).status_code == 422


def test_missing_field_is_rejected():
    payload = dict(VALID)
    payload.pop("rainfall")
    response = client.post("/predict", json=payload)
    assert response.status_code == 422
    assert any("rainfall" in str(detail["loc"]) for detail in response.json()["detail"])


def test_non_numeric_input_is_rejected():
    assert client.post("/predict", json={**VALID, "temperature": "hot"}).status_code == 422


def test_unknown_field_is_rejected():
    assert client.post("/predict", json={**VALID, "organic": True}).status_code == 422
