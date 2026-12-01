const express = require("express");
const { ApiError, asyncHandler } = require("../utils/errors");

/**
 * GET /api/market
 *   ?state=Maharashtra   optional state filter (exact feed spelling)
 *   ?commodity=Onion     optional commodity filter (exact feed spelling)
 *   ?limit=10            1..100 (capped by the API key in use)
 *   ?refresh=1           refetch from the provider if the cached copy is > 60 s old
 *
 * Every row is fetched live from the data.gov.in Agmarknet feed; there is no sample
 * fallback in this route.
 */
function createMarketRouter({ marketService }) {
  const router = express.Router();

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const limitRaw = req.query.limit;
      const limit = limitRaw === undefined ? undefined : Number(limitRaw);
      if (limitRaw !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100)) {
        throw ApiError.badRequest("limit must be an integer between 1 and 100.");
      }

      const payload = await marketService.getPrices({
        state: req.query.state,
        commodity: req.query.commodity,
        limit,
        refresh: req.query.refresh === "1",
      });
      res.json(payload);
    })
  );

  return router;
}

module.exports = { createMarketRouter };
