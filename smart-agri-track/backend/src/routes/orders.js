const express = require("express");
const { asyncHandler, ApiError } = require("../utils/errors");
const { requireAuth } = require("../middleware/auth");
const v = require("../utils/validate");
const cartService = require("../services/cart");
const orderService = require("../services/orders");

function createOrdersRouter({ db, orderService: injected = orderService }) {
  const router = express.Router();
  router.use(requireAuth);

  // POST /api/orders - checkout. Prices and stock are always resolved server-side;
  // any client-supplied price is ignored. An optional idempotency key makes retries safe.
  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const addressId = v.string(req.body?.addressId, "Delivery address", { max: 100 });
      const idempotencyKey = req.body?.idempotencyKey
        ? v.string(req.body.idempotencyKey, "Idempotency key", { min: 8, max: 100 })
        : null;

      let items = req.body?.items;
      if (items === undefined) {
        const cart = cartService.getCartView(db, req.user.id);
        if (cart.items.length === 0) throw ApiError.badRequest("Your cart is empty.");
        items = cart.items.map((item) => ({ productId: item.productId, quantity: item.quantity }));
      }

      const { order, reused } = injected.createOrder(db, {
        userId: req.user.id,
        items,
        addressId,
        idempotencyKey,
      });

      // The server cart is cleared only after the order (and its stock reservation) exists.
      cartService.clearCart(db, req.user.id);

      res.status(reused ? 200 : 201).json({ order, reused });
    })
  );

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      res.json({ orders: injected.listOrders(db, req.user.id) });
    })
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      res.json(injected.getOrderDetail(db, req.params.id, { userId: req.user.id }));
    })
  );

  router.post(
    "/:id/cancel",
    asyncHandler(async (req, res) => {
      const reason = v.string(req.body?.reason, "Cancellation reason", { max: 300, required: false });
      const order = await injected.cancelOrder(db, {
        orderId: req.params.id,
        userId: req.user.id,
        reason,
      });
      res.json({ order });
    })
  );

  return router;
}

module.exports = { createOrdersRouter };
