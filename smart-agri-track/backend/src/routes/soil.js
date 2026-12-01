const express = require("express");
const crypto = require("crypto");
const { asyncHandler, ApiError } = require("../utils/errors");
const { requireAuth } = require("../middleware/auth");
const v = require("../utils/validate");
const { getCropInfo } = require("../data/cropGuide");

const SOIL_INPUT_BOUNDS = {
  N: { label: "Nitrogen (N)", min: 0, max: 300, unit: "kg/ha" },
  P: { label: "Phosphorus (P)", min: 0, max: 300, unit: "kg/ha" },
  K: { label: "Potassium (K)", min: 0, max: 300, unit: "kg/ha" },
  temperature: { label: "Temperature", min: -10, max: 55, unit: "°C" },
  humidity: { label: "Relative humidity", min: 0, max: 100, unit: "%" },
  ph: { label: "Soil pH", min: 0, max: 14, unit: "pH" },
  rainfall: { label: "Rainfall", min: 0, max: 1000, unit: "mm" },
};

function parseInputs(body) {
  const inputs = {};
  for (const [field, bounds] of Object.entries(SOIL_INPUT_BOUNDS)) {
    inputs[field] = v.number(body?.[field], bounds.label, { min: bounds.min, max: bounds.max });
  }
  return inputs;
}

function toAnalysis(row) {
  const candidates = JSON.parse(row.candidates_json).map((candidate) => ({
    ...candidate,
    info: getCropInfo(candidate.crop),
  }));
  return {
    id: row.id,
    inputs: {
      N: row.nitrogen,
      P: row.phosphorus,
      K: row.potassium,
      temperature: row.temperature,
      humidity: row.humidity,
      ph: row.ph,
      rainfall: row.rainfall,
    },
    locationLabel: row.location_label,
    location:
      row.latitude !== null && row.longitude !== null
        ? { lat: row.latitude, lon: row.longitude }
        : null,
    model: { name: row.model_name, version: row.model_version },
    candidates,
    topFactors: JSON.parse(row.top_factors_json),
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function createSoilRouter({ db, mlClient }) {
  const router = express.Router();

  router.get(
    "/model-info",
    requireAuth,
    asyncHandler(async (_req, res) => {
      res.json(await mlClient.info());
    })
  );

  router.post(
    "/analyze",
    requireAuth,
    asyncHandler(async (req, res) => {
      const inputs = parseInputs(req.body);
      const latitude = v.number(req.body?.latitude, "Latitude", { min: -90, max: 90, required: false });
      const longitude = v.number(req.body?.longitude, "Longitude", { min: -180, max: 180, required: false });
      const locationLabel = v.string(req.body?.locationLabel, "Location", { max: 120, required: false });
      const notes = v.string(req.body?.notes, "Notes", { max: 500, required: false });

      const prediction = await mlClient.predict(inputs);

      const id = crypto.randomUUID();
      db.prepare(
        `INSERT INTO soil_analyses (id, user_id, nitrogen, phosphorus, potassium, temperature, humidity, ph, rainfall,
          location_label, latitude, longitude, top_crop, confidence, model_name, model_version,
          candidates_json, top_factors_json, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        req.user.id,
        inputs.N,
        inputs.P,
        inputs.K,
        inputs.temperature,
        inputs.humidity,
        inputs.ph,
        inputs.rainfall,
        locationLabel,
        latitude,
        longitude,
        prediction.candidates[0].crop,
        prediction.candidates[0].confidence,
        prediction.modelName,
        prediction.modelVersion,
        JSON.stringify(prediction.candidates),
        JSON.stringify(prediction.topFactors),
        notes
      );

      const row = db.prepare("SELECT * FROM soil_analyses WHERE id = ?").get(id);
      res.status(201).json({
        ...toAnalysis(row),
        featureImportance: prediction.featureImportance,
        metrics: prediction.metrics,
        limitations: prediction.limitations,
        disclaimer: prediction.disclaimer,
        modelNote:
          "Predictions come from a scikit-learn classifier trained on a public crop recommendation dataset. Confidence is a model score, not a success probability.",
      });
    })
  );

  router.get(
    "/history",
    requireAuth,
    asyncHandler(async (req, res) => {
      const rows = db
        .prepare("SELECT * FROM soil_analyses WHERE user_id = ? ORDER BY created_at DESC LIMIT 100")
        .all(req.user.id);
      res.json(rows.map(toAnalysis));
    })
  );

  router.post(
    "/compare",
    requireAuth,
    asyncHandler(async (req, res) => {
      const ids = req.body?.ids;
      if (!Array.isArray(ids) || ids.length < 2 || ids.length > 4) {
        throw ApiError.badRequest("Provide 2 to 4 saved analysis ids to compare.");
      }
      const rows = [];
      for (const id of ids) {
        if (typeof id !== "string") throw ApiError.badRequest("Analysis ids must be strings.");
        const row = db.prepare("SELECT * FROM soil_analyses WHERE id = ? AND user_id = ?").get(id, req.user.id);
        if (!row) throw ApiError.notFound("One of the analyses was not found.");
        rows.push(toAnalysis(row));
      }
      res.json({ analyses: rows });
    })
  );

  router.get(
    "/:id",
    requireAuth,
    asyncHandler(async (req, res) => {
      const row = db
        .prepare("SELECT * FROM soil_analyses WHERE id = ? AND user_id = ?")
        .get(req.params.id, req.user.id);
      if (!row) throw ApiError.notFound("Analysis not found.");
      res.json(toAnalysis(row));
    })
  );

  router.delete(
    "/:id",
    requireAuth,
    asyncHandler(async (req, res) => {
      const result = db
        .prepare("DELETE FROM soil_analyses WHERE id = ? AND user_id = ?")
        .run(req.params.id, req.user.id);
      if (result.changes !== 1) throw ApiError.notFound("Analysis not found.");
      res.json({ deleted: true, id: req.params.id });
    })
  );

  return router;
}

module.exports = { createSoilRouter, SOIL_INPUT_BOUNDS };
