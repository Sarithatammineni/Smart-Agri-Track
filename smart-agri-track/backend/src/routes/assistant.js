const express = require("express");
const { asyncHandler } = require("../utils/errors");
const v = require("../utils/validate");

function createAssistantRouter({ assistant }) {
  const router = express.Router();

  // POST /api/assistant - public. Context is whatever the client already displays;
  // the assistant has no database access.
  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const message = v.string(req.body?.message, "Message", { min: 1, max: 600 });
      const result = assistant.reply(message, req.body?.context);
      res.json(result);
    })
  );

  return router;
}

module.exports = { createAssistantRouter };
