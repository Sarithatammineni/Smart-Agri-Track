const express = require("express");
const { asyncHandler, ApiError } = require("../utils/errors");
const v = require("../utils/validate");

function coords(req) {
  return {
    lat: v.number(req.query.lat, "Latitude", { min: -90, max: 90 }),
    lon: v.number(req.query.lon, "Longitude", { min: -180, max: 180 }),
  };
}

function createWeatherRouter({ weatherService }) {
  const router = express.Router();

  // GET /api/weather?lat=&lon= - current conditions + forecast + cautious guidance.
  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const { lat, lon } = coords(req);
      // Optional place name the client already knows (search result), used when the provider
      // does not return one itself.
      const label = req.query.label
        ? v.string(req.query.label, "Location label", { min: 1, max: 80 })
        : null;
      const [current, forecast] = await Promise.all([
        weatherService.getCurrent(lat, lon, { label }),
        weatherService.getForecast(lat, lon, { label }).catch(() => null),
      ]);
      res.json({
        current,
        forecast,
        guidance: weatherService.buildGuidance(current, forecast),
        provider: current.source,
        units: { temperature: "°C", wind: "m/s", rainfall: "mm" },
        note: `Current conditions are observations from ${current.source}; forecast rows are model output and can change.`,
      });
    })
  );

  // GET /api/weather/search?q= - manual location fallback (no browser permission needed).
  router.get(
    "/search",
    asyncHandler(async (req, res) => {
      const q = v.string(req.query.q, "Search term", { min: 2, max: 80 });
      const results = await weatherService.searchLocations(q);
      if (!results.length) throw ApiError.notFound("No matching location found. Try a district or city name.");
      res.json({ results });
    })
  );

  // GET /api/weather/reverse?lat=&lon= - place name for GPS coordinates.
  router.get(
    "/reverse",
    asyncHandler(async (req, res) => {
      const { lat, lon } = coords(req);
      const place = await weatherService.reverseGeocode(lat, lon);
      res.json({ location: place });
    })
  );

  return router;
}

module.exports = { createWeatherRouter };
