const express = require("express");
const { asyncHandler } = require("../utils/errors");
const { requireAuth } = require("../middleware/auth");
const v = require("../utils/validate");
const cartService = require("../services/cart");

function createCartRouter({ db }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get("/", (req, res) => {
    res.json(cartService.getCartView(db, req.user.id));
  });

  router.post(
    "/items",
    asyncHandler(async (req, res) => {
      const productId = v.string(req.body?.productId, "Product", { max: 100 });
      const quantity = v.integer(req.body?.quantity ?? 1, "Quantity", { min: 1, max: 99 });
      res.status(201).json(cartService.addItem(db, req.user.id, productId, quantity));
    })
  );

  router.patch(
    "/items/:productId",
    asyncHandler(async (req, res) => {
      const quantity = v.integer(req.body?.quantity, "Quantity", { min: 1, max: 99 });
      res.json(cartService.updateItem(db, req.user.id, req.params.productId, quantity));
    })
  );

  router.delete(
    "/items/:productId",
    asyncHandler(async (req, res) => {
      res.json(cartService.removeItem(db, req.user.id, req.params.productId));
    })
  );

  router.delete(
    "/",
    asyncHandler(async (req, res) => {
      res.json(cartService.clearCart(db, req.user.id));
    })
  );

  return router;
}

module.exports = { createCartRouter };
