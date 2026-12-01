const express = require("express");
const { listCrops, getCropInfo, CROP_DISCLAIMER } = require("../data/cropGuide");
const { ApiError } = require("../utils/errors");

function createCropsRouter() {
  const router = express.Router();

  router.get("/", (_req, res) => {
    res.json({ crops: listCrops(), disclaimer: CROP_DISCLAIMER });
  });

  router.get("/:name", (req, res, next) => {
    const crop = getCropInfo(req.params.name);
    if (!crop) return next(ApiError.notFound("Crop not found in the guide."));
    res.json(crop);
  });

  return router;
}

module.exports = { createCropsRouter };
