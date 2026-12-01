/**
 * Order lifecycle: creation with atomic inventory reservation, payment reconciliation,
 * cancellation/refund and fulfilment status transitions.
 *
 * Inventory model: stock is decremented atomically inside the checkout transaction
 * (a reservation), so two concurrent checkouts can never oversell. Stock is restored
 * when an order is cancelled or a payment fails and the order is released.
 */
const crypto = require("crypto");
const { config } = require("../config");
const { transaction } = require("../db");
const { ApiError } = require("../utils/errors");
const { shippingFor } = require("./cart");

// Simulated delivery partners. A production deployment would assign these from a
// logistics partner API; they are sample names, not real businesses.
const DELIVERY_AGENTS = [
  { name: "Delivery partner A", phone: "+91 90000 11111" },
  { name: "Delivery partner B", phone: "+91 90000 22222" },
  { name: "Delivery partner C", phone: "+91 90000 33333" },
];

const STATUS_FLOW = ["confirmed", "processing", "shipped", "out_for_delivery", "delivered"];
const NEXT_STATUS = {
  confirmed: "processing",
  processing: "shipped",
  shipped: "out_for_delivery",
  out_for_delivery: "delivered",
};

function parseJson(text, fallback = null) {
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function newOrderNumber() {
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const random = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `SAT-${stamp}${random}`;
}

function ensureAddress(db, userId, addressId) {
  const address = db
    .prepare("SELECT * FROM addresses WHERE id = ? AND user_id = ?")
    .get(addressId, userId);
  if (!address) throw ApiError.badRequest("Select a saved delivery address before checkout.");
  return {
    id: address.id,
    label: address.label,
    recipientName: address.recipient_name,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2,
    city: address.city,
    state: address.state,
    pincode: address.pincode,
  };
}

function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw ApiError.badRequest("Your cart is empty.");
  }
  if (items.length > 50) throw ApiError.badRequest("Too many distinct items in one order.");

  const merged = new Map();
  for (const item of items) {
    const productId = typeof item?.productId === "string" ? item.productId.trim() : "";
    const quantity = Number(item?.quantity);
    if (!productId) throw ApiError.badRequest("Each cart item needs a productId.");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw ApiError.badRequest("Each item quantity must be a whole number between 1 and 99.");
    }
    merged.set(productId, (merged.get(productId) || 0) + quantity);
  }
  for (const [productId, quantity] of merged) {
    if (quantity > 99) throw ApiError.badRequest(`Quantity for ${productId} exceeds 99.`);
  }
  return [...merged.entries()].map(([productId, quantity]) => ({ productId, quantity }));
}

function getOrderDetail(db, orderId, { userId = null, isAdmin = false } = {}) {
  const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  if (!row) throw ApiError.notFound("Order not found.");
  // Internal service calls omit userId; user-facing calls always pass it.
  if (!isAdmin && userId !== null && userId !== undefined && row.user_id !== userId) {
    throw ApiError.notFound("Order not found.");
  }

  const items = db
    .prepare(
      `SELECT oi.*, p.slug AS product_slug, p.is_active AS product_active
       FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = ? ORDER BY oi.rowid ASC`
    )
    .all(orderId)
    .map((item) => ({
      productId: item.product_id,
      name: item.name_snapshot,
      quantity: item.quantity,
      unitPricePaise: item.unit_price_paise,
      lineTotalPaise: item.line_total_paise,
      productSlug: item.product_slug,
      productActive: item.product_active === 1,
    }));

  const payment = db
    .prepare("SELECT * FROM payments WHERE order_id = ? ORDER BY rowid DESC LIMIT 1")
    .get(orderId);

  return {
    id: row.id,
    orderNumber: row.order_number,
    status: row.status,
    paymentStatus: row.payment_status,
    subtotalPaise: row.subtotal_paise,
    shippingPaise: row.shipping_paise,
    totalPaise: row.total_paise,
    currency: row.currency,
    address: parseJson(row.delivery_address),
    deliveryAgent: parseJson(row.delivery_agent),
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    payment: payment
      ? {
          provider: payment.provider,
          status: payment.status,
          providerOrderId: payment.provider_order_id,
          providerPaymentId: payment.provider_payment_id,
          amountPaise: payment.amount_paise,
          method: payment.method,
          requestedMethod: payment.requested_method || null,
          requestedUpiApp: payment.requested_upi_app || null,
          signatureVerified: payment.signature_verified === 1,
          createdAt: payment.created_at,
        }
      : null,
    cancellationReason: row.cancellation_reason,
    cancellable:
      row.payment_status !== "paid" && ["pending_payment", "confirmed"].includes(row.status),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function listOrders(db, userId) {
  const rows = db
    .prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId);
  return rows.map((row) => {
    const items = db
      .prepare("SELECT name_snapshot, quantity FROM order_items WHERE order_id = ?")
      .all(row.id);
    return {
      id: row.id,
      orderNumber: row.order_number,
      status: row.status,
      paymentStatus: row.payment_status,
      totalPaise: row.total_paise,
      itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
      firstItemName: items[0]?.name_snapshot || null,
      createdAt: row.created_at,
    };
  });
}

function createOrder(db, { userId, items, addressId, idempotencyKey = null, notes = null }) {
  const normalized = normalizeItems(items);

  if (idempotencyKey) {
    const existing = db
      .prepare("SELECT id FROM orders WHERE user_id = ? AND idempotency_key = ?")
      .get(userId, idempotencyKey);
    if (existing) {
      return { order: getOrderDetail(db, existing.id, { userId }), reused: true };
    }
  }

  const orderId = crypto.randomUUID();
  const now = new Date().toISOString();

  transaction((tx) => {
    const address = ensureAddress(tx, userId, addressId);

    const lines = [];
    let subtotal = 0;

    for (const { productId, quantity } of normalized) {
      const product = tx
        .prepare("SELECT * FROM products WHERE id = ? AND is_active = 1")
        .get(productId);
      if (!product) {
        throw ApiError.badRequest("One of the products in your cart is no longer available.", {
          productId,
        });
      }

      // Atomic conditional decrement prevents overselling under concurrency.
      const result = tx
        .prepare("UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ?")
        .run(quantity, now, productId, quantity);
      if (result.changes !== 1) {
        throw ApiError.conflict(
          `${product.name} does not have enough stock. Available: ${product.stock}.`,
          { productId, available: product.stock }
        );
      }

      const lineTotal = product.price_paise * quantity;
      subtotal += lineTotal;
      lines.push({
        productId,
        name: product.name,
        unitPricePaise: product.price_paise,
        quantity,
        lineTotalPaise: lineTotal,
        unit: product.unit,
      });
    }

    const shipping = shippingFor(subtotal);
    tx.prepare(
      `INSERT INTO orders (id, order_number, user_id, status, payment_status, subtotal_paise,
        shipping_paise, total_paise, currency, delivery_address, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, 'pending_payment', 'pending', ?, ?, ?, 'INR', ?, ?, ?, ?)`
    ).run(
      orderId,
      newOrderNumber(),
      userId,
      subtotal,
      shipping,
      subtotal + shipping,
      JSON.stringify(address),
      idempotencyKey,
      now,
      now
    );

    const insertItem = tx.prepare(
      `INSERT INTO order_items (id, order_id, product_id, name_snapshot, unit_price_paise, quantity, line_total_paise)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const insertMovement = tx.prepare(
      `INSERT INTO inventory_movements (id, product_id, order_id, delta, reason) VALUES (?, ?, ?, ?, ?)`
    );

    for (const line of lines) {
      insertItem.run(
        crypto.randomUUID(),
        orderId,
        line.productId,
        line.name,
        line.unitPricePaise,
        line.quantity,
        line.lineTotalPaise
      );
      insertMovement.run(crypto.randomUUID(), line.productId, orderId, -line.quantity, "order_reserved");
    }

    if (notes) {
      tx.prepare("UPDATE orders SET cancellation_reason = NULL WHERE id = ?").run(orderId);
    }
  });

  return { order: getOrderDetail(db, orderId, { userId }), reused: false };
}

async function cancelOrder(db, { orderId, userId, isAdmin = false, reason, gateway = null }) {
  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  if (!order) throw ApiError.notFound("Order not found.");
  if (!isAdmin && order.user_id !== userId) throw ApiError.notFound("Order not found.");
  if (order.status === "cancelled") return getOrderDetail(db, orderId, { userId, isAdmin });
  if (order.status === "delivered") throw ApiError.conflict("Delivered orders cannot be cancelled.");
  if (!isAdmin && ["shipped", "out_for_delivery"].includes(order.status)) {
    throw ApiError.conflict("This order has already been shipped. Please contact support.");
  }
  if (!isAdmin && order.payment_status === "paid") {
    throw ApiError.conflict("Paid orders need a refund. Please contact support to cancel.");
  }

  let refundReference = null;
  if (order.payment_status === "paid") {
    const payment = db
      .prepare("SELECT * FROM payments WHERE order_id = ? AND provider_payment_id IS NOT NULL ORDER BY rowid DESC LIMIT 1")
      .get(orderId);
    if (!payment) throw ApiError.conflict("No captured payment found to refund.");
    if (!isAdmin) throw ApiError.forbidden("Only an administrator can refund a paid order.");
    if (!gateway) throw ApiError.unavailable("Refund gateway is not configured.");
    const refund = await gateway.refund({
      paymentId: payment.provider_payment_id,
      amountPaise: payment.amount_paise,
      notes: { orderId, reason: reason || "admin cancellation" },
    });
    refundReference = refund?.id || null;
  }

  const now = new Date().toISOString();
  transaction((tx) => {
    const items = tx.prepare("SELECT * FROM order_items WHERE order_id = ?").all(orderId);
    const restore = tx.prepare("UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?");
    const movement = tx.prepare(
      "INSERT INTO inventory_movements (id, product_id, order_id, delta, reason) VALUES (?, ?, ?, ?, ?)"
    );
    for (const item of items) {
      restore.run(item.quantity, now, item.product_id);
      movement.run(crypto.randomUUID(), item.product_id, orderId, item.quantity, "order_cancelled");
    }

    tx.prepare(
      `UPDATE orders SET status = 'cancelled', payment_status = ?, cancellation_reason = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      order.payment_status === "paid" ? "refunded" : "cancelled",
      reason || (isAdmin ? "Cancelled by administrator" : "Cancelled by customer"),
      now,
      orderId
    );

    if (refundReference) {
      tx.prepare(
        "UPDATE payments SET status = 'refunded', updated_at = ? WHERE order_id = ? AND status = 'captured'"
      ).run(now, orderId);
    }
  });

  return getOrderDetail(db, orderId, { userId, isAdmin });
}

function recordPaymentOrder(
  db,
  { orderId, providerOrderId, amountPaise, provider = "razorpay", requestedMethod = null, requestedUpiApp = null }
) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO payments (id, order_id, provider, provider_order_id, amount_paise, status,
       requested_method, requested_upi_app, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'created', ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), orderId, provider, providerOrderId, amountPaise, requestedMethod, requestedUpiApp, now, now);
}

function findOrderByProviderOrderId(db, providerOrderId) {
  return db
    .prepare(
      `SELECT o.* FROM orders o JOIN payments p ON p.order_id = o.id
       WHERE p.provider_order_id = ? LIMIT 1`
    )
    .get(providerOrderId);
}

function markPaid(db, orderId, { providerPaymentId, providerOrderId, amountPaise, method, signatureVerified }) {
  return transaction((tx) => {
    const order = tx.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
    if (!order) throw ApiError.notFound("Order not found.");
    if (order.status === "cancelled") {
      throw ApiError.conflict("This order was cancelled and cannot be paid.");
    }
    if (order.payment_status === "paid") {
      return { order: getOrderDetail(tx, orderId), duplicate: true };
    }
    if (amountPaise !== undefined && amountPaise !== null && Number(amountPaise) !== order.total_paise) {
      throw ApiError.conflict("Payment amount does not match the order total.", {
        expectedPaise: order.total_paise,
        receivedPaise: Number(amountPaise),
      });
    }

    const now = new Date().toISOString();
    const agent = DELIVERY_AGENTS[crypto.randomInt(DELIVERY_AGENTS.length)];

    tx.prepare(
      `UPDATE orders SET payment_status = 'paid', status = 'confirmed', delivery_agent = ?, updated_at = ?
       WHERE id = ?`
    ).run(JSON.stringify(agent), now, orderId);

    const payment = tx
      .prepare("SELECT * FROM payments WHERE order_id = ? AND (provider_order_id = ? OR ? IS NULL) ORDER BY rowid DESC LIMIT 1")
      .get(orderId, providerOrderId || null, providerOrderId || null);

    if (payment) {
      tx.prepare(
        `UPDATE payments SET provider_payment_id = COALESCE(?, provider_payment_id), status = 'captured',
         method = ?, signature_verified = ?, updated_at = ? WHERE id = ?`
      ).run(providerPaymentId, method || null, signatureVerified ? 1 : 0, now, payment.id);
    } else {
      tx.prepare(
        `INSERT INTO payments (id, order_id, provider_order_id, provider_payment_id, amount_paise, status,
          method, signature_verified, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'captured', ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        orderId,
        providerOrderId || null,
        providerPaymentId || null,
        order.total_paise,
        method || null,
        signatureVerified ? 1 : 0,
        now,
        now
      );
    }

    return { order: getOrderDetail(tx, orderId), duplicate: false };
  });
}

function markPaymentFailed(db, { providerOrderId, reason }) {
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `UPDATE payments SET status = 'failed', failure_reason = ?, updated_at = ?
       WHERE provider_order_id = ? AND status != 'captured'`
    )
    .run(reason || "Payment failed", now, providerOrderId);
  return result.changes;
}

function advanceStatus(db, { orderId, status }) {
  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  if (!order) throw ApiError.notFound("Order not found.");
  if (order.status === "cancelled") throw ApiError.conflict("Cancelled orders cannot be advanced.");
  if (!STATUS_FLOW.includes(status)) {
    throw ApiError.badRequest(`Status must be one of: ${STATUS_FLOW.join(", ")}.`);
  }

  const currentIndex = STATUS_FLOW.indexOf(order.status);
  const targetIndex = STATUS_FLOW.indexOf(status);
  if (targetIndex <= currentIndex) {
    throw ApiError.conflict(`Order is already at "${order.status}" or later.`);
  }
  if (order.payment_status !== "paid" && status !== "confirmed") {
    throw ApiError.conflict("Only paid orders can move into fulfilment.");
  }

  db.prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?").run(
    status,
    new Date().toISOString(),
    orderId
  );
  return getOrderDetail(db, orderId, { isAdmin: true });
}

module.exports = {
  STATUS_FLOW,
  NEXT_STATUS,
  DELIVERY_AGENTS,
  createOrder,
  getOrderDetail,
  listOrders,
  markPaid,
  markPaymentFailed,
  recordPaymentOrder,
  findOrderByProviderOrderId,
  cancelOrder,
  advanceStatus,
  shippingFor,
  config,
};
