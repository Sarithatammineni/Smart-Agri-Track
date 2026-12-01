"""
Smart Agri Track - crop recommendation microservice.

Run locally:
    uvicorn app.main:app --app-dir ml --port 8001 --reload

The Node backend calls POST /predict; this service never talks to the database.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, field_validator

from . import model_service

app = FastAPI(
    title="Smart Agri Track - Crop Recommendation API",
    version="2.0.0",
    description="Serves predictions from the trained scikit-learn crop recommendation model.",
)

# The service is only called server-to-server; no browser origin needs access.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5000", "http://127.0.0.1:5000"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.on_event("startup")
def warm_model():
    """Load the model before accepting traffic.

    The first scikit-learn import plus joblib load can take tens of seconds on a cold machine;
    doing it here means the Node backend's first prediction request is not the one paying that
    cost (and timing out).
    """
    try:
        model_service.load_artifacts()
    except model_service.ModelNotReady:
        # /health and /predict report the missing artifact with a 503 and a clear message.
        pass


class SoilInput(BaseModel):
    """The seven agronomic features used by the model, with units documented."""

    model_config = ConfigDict(extra="forbid")

    N: Annotated[float, Field(ge=0, le=300, description="Nitrogen content (kg/ha)")]
    P: Annotated[float, Field(ge=0, le=300, description="Phosphorus content (kg/ha)")]
    K: Annotated[float, Field(ge=0, le=300, description="Potassium content (kg/ha)")]
    temperature: Annotated[float, Field(ge=-10, le=55, description="Average temperature (deg C)")]
    humidity: Annotated[float, Field(ge=0, le=100, description="Relative humidity (%)")]
    ph: Annotated[float, Field(ge=0, le=14, description="Soil pH")]
    rainfall: Annotated[float, Field(ge=0, le=1000, description="Rainfall (mm)")]

    @field_validator("N", "P", "K", "temperature", "humidity", "ph", "rainfall", mode="before")
    @classmethod
    def must_be_numeric(cls, value):
        if isinstance(value, bool) or value is None:
            raise ValueError("must be a number")
        try:
            number = float(value)
        except (TypeError, ValueError) as exc:
            raise ValueError("must be a number") from exc
        if number != number or number in (float("inf"), float("-inf")):
            raise ValueError("must be a finite number")
        return number


@app.get("/health")
def health():
    try:
        model_service.load_artifacts()
    except model_service.ModelNotReady as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "ok", "service": "crop-recommendation", "modelReady": True}


@app.get("/model-info")
def model_info():
    try:
        return model_service.model_info()
    except model_service.ModelNotReady as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/predict")
def predict(payload: SoilInput):
    try:
        return model_service.predict(payload.model_dump())
    except model_service.ModelNotReady as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:  # pragma: no cover - defensive guard
        raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}") from exc
