const express = require("express");
const crypto = require("crypto");
const { asyncHandler, ApiError } = require("../utils/errors");
const { requireAdmin } = require("../middleware/auth");
const v = require("../utils/validate");
const { toProduct, getProduct, getProductRow } = require("../services/catalog");
const orderService = require("../services/orders");

function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function ensureUniqueSlug(db, base, productId = null) {
  let slug = base || `product-${Date.now().toString(36)}`;
  let suffix = 1;
  while (true) {
    const row = db.prepare("SELECT id FROM products WHERE slug = ?").get(slug);
    if (!row || row.id === productId) return slug;
    slug = `${base}-${++suffix}`;
  }
}

function productPayload(db, body) {
  const categoryId = v.string(body?.categoryId, "Category", { max: 60 });
  const category = db.prepare("SELECT id FROM categories WHERE id = ? OR slug = ?").get(categoryId, categoryId);
  if (!category) throw ApiError.badRequest("Choose an existing category.");

  const sku = v.string(body?.sku, "SKU", { min: 2, max: 40 }).toUpperCase();
  const specifications = body?.specifications;
  if (specifications !== undefined && (specifications === null || typeof specifications !== "object" || Array.isArray(specifications))) {
    throw ApiError.badRequest("Specifications must be an object of key/value pairs.");
  }

  return {
    categoryId: category.id,
    name: v.string(body?.name, "Product name", { min: 3, max: 140 }),
    sku,
    description: v.string(body?.description, "Description", { min: 10, max: 2000 }),
    pricePaise: v.integer(body?.pricePaise, "Price (paise)", { min: 0, max: 100000000 }),
    unit: v.string(body?.unit, "Unit", { min: 1, max: 30 }),
    stock: v.integer(body?.stock ?? 0, "Stock", { min: 0, max: 1000000 }),
    sellerName: v.string(body?.sellerName, "Seller name", { min: 2, max: 120, required: false }),
    specifications: specifications ? JSON.stringify(specifications).slice(0, 4000) : null,
    usageInfo: v.string(body?.usageInfo, "Usage information", { max: 2000, required: false }),
    safetyInfo: v.string(body?.safetyInfo, "Safety information", { max: 2000, required: false }),
    isActive: v.boolean(body?.isActive, true) ? 1 : 0,
  };
}

function createAdminRouter({ db, gateway, orderService: orders = orderService }) {
  const router = express.Router();
  router.use(requireAdmin);

  router.get(
    "/stats",
    asyncHandler(async (_req, res) => {
      const scalar = (sql, ...params) => db.prepare(sql).get(...params);
      const users = scalar("SELECT COUNT(*) AS n FROM users").n;
      const products = scalar("SELECT COUNT(*) AS n FROM products WHERE is_active = 1").n;
      const lowStock = scalar("SELECT COUNT(*) AS n FROM products WHERE is_active = 1 AND stock <= 5").n;
      const orders = scalar("SELECT COUNT(*) AS n FROM orders").n;
      const paidOrders = scalar("SELECT COUNT(*) AS n FROM orders WHERE payment_status = 'paid'").n;
      const revenue = scalar("SELECT COALESCE(SUM(total_paise), 0) AS n FROM orders WHERE payment_status = 'paid'").n;
      const pendingFulfilment = scalar(
        "SELECT COUNT(*) AS n FROM orders WHERE payment_status = 'paid' AND status NOT IN ('delivered','cancelled')"
      ).n;
      const pendingPayments = scalar("SELECT COUNT(*) AS n FROM orders WHERE payment_status = 'pending'").n;

      res.json({ users, products, lowStock, orders, paidOrders, revenuePaise: revenue, pendingFulfilment, pendingPayments });
    })
  );

  // ---------- Products ----------
  router.get(
    "/products",
    asyncHandler(async (req, res) => {
      const q = req.query.q ? `%${String(req.query.q).toLowerCase()}%` : null;
      const rows = q
        ? db
            .prepare(
              `SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p
               JOIN categories c ON c.id = p.category_id
               WHERE LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ? ORDER BY p.updated_at DESC`
            )
            .all(q, q)
        : db
            .prepare(
              `SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p
               JOIN categories c ON c.id = p.category_id ORDER BY p.updated_at DESC`
            )
            .all();
      res.json({ items: rows.map((r) => toProduct(r, { includeInactive: true })) });
    })
  );

  router.post(
    "/products",
    asyncHandler(async (req, res) => {
      const data = productPayload(db, req.body);
      const id = crypto.randomUUID();
      const slug = ensureUniqueSlug(db, slugify(data.name));
      try {
        db.prepare(
          `INSERT INTO products (id, sku, category_id, name, slug, description, price_paise, unit, stock,
            seller_name, specifications, usage_info, safety_info, is_active, is_sample)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
        ).run(
          id,
          data.sku,
          data.categoryId,
          data.name,
          slug,
          data.description,
          data.pricePaise,
          data.unit,
          data.stock,
          data.sellerName,
          data.specifications,
          data.usageInfo,
          data.safetyInfo,
          data.isActive
        );
      } catch (err) {
        if (String(err.message).includes("UNIQUE")) {
          throw ApiError.conflict("A product with that SKU already exists.");
        }
        throw err;
      }
      res.status(201).json(toProduct(getProductRow(db, id), { includeInactive: true }));
    })
  );

  router.patch(
    "/products/:id",
    asyncHandler(async (req, res) => {
      const existing = getProduct(db, req.params.id);
      const merged = {
        categoryId: req.body?.categoryId ?? existing.category.id,
        name: req.body?.name ?? existing.name,
        sku: req.body?.sku ?? existing.sku,
        description: req.body?.description ?? existing.description,
        pricePaise: req.body?.pricePaise ?? existing.pricePaise,
        unit: req.body?.unit ?? existing.unit,
        stock: req.body?.stock ?? existing.stock,
        sellerName: req.body?.sellerName ?? existing.sellerName,
        specifications: req.body?.specifications ?? existing.specifications,
        usageInfo: req.body?.usageInfo ?? existing.usageInfo,
        safetyInfo: req.body?.safetyInfo ?? existing.safetyInfo,
        isActive: req.body?.isActive ?? existing.isActive,
      };
      const data = productPayload(db, merged);
      const slug = req.body?.name ? ensureUniqueSlug(db, slugify(data.name), existing.id) : existing.slug;

      try {
        db.prepare(
          `UPDATE products SET sku = ?, category_id = ?, name = ?, slug = ?, description = ?, price_paise = ?,
           unit = ?, stock = ?, seller_name = ?, specifications = ?, usage_info = ?, safety_info = ?,
           is_active = ?, updated_at = ? WHERE id = ?`
        ).run(
          data.sku,
          data.categoryId,
          data.name,
          slug,
          data.description,
          data.pricePaise,
          data.unit,
          data.stock,
          data.sellerName,
          data.specifications,
          data.usageInfo,
          data.safetyInfo,
          data.isActive,
          new Date().toISOString(),
          existing.id
        );
      } catch (err) {
        if (String(err.message).includes("UNIQUE")) {
          throw ApiError.conflict("A product with that SKU already exists.");
        }
        throw err;
      }
      res.json(toProduct(getProductRow(db, existing.id), { includeInactive: true }));
    })
  );

  // Soft delete keeps historical order references intact.
  router.delete(
    "/products/:id",
    asyncHandler(async (req, res) => {
      const result = db
        .prepare("UPDATE products SET is_active = 0, updated_at = ? WHERE id = ?")
        .run(new Date().toISOString(), req.params.id);
      if (result.changes !== 1) throw ApiError.notFound("Product not found.");
      res.json({ deactivated: true, id: req.params.id });
    })
  );

  router.post(
    "/products/:id/stock",
    asyncHandler(async (req, res) => {
      const product = getProduct(db, req.params.id);
      const delta = v.integer(req.body?.delta, "Stock change", { min: -1000000, max: 1000000 });
      const reason = v.string(req.body?.reason, "Reason", { min: 3, max: 200 });
      if (delta === 0) throw ApiError.badRequest("Stock change cannot be zero.");
      if (product.stock + delta < 0) throw ApiError.badRequest("Stock cannot go below zero.");

      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?").run(
          delta,
          new Date().toISOString(),
          product.id
        );
        db.prepare(
          "INSERT INTO inventory_movements (id, product_id, delta, reason) VALUES (?, ?, ?, ?)"
        ).run(crypto.randomUUID(), product.id, delta, `admin: ${reason}`);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      res.json(toProduct(getProductRow(db, product.id), { includeInactive: true }));
    })
  );

  // ---------- Categories ----------
  router.get(
    "/categories",
    asyncHandler(async (_req, res) => {
      res.json({ categories: db.prepare("SELECT * FROM categories ORDER BY sort_order ASC, name ASC").all() });
    })
  );

  router.post(
    "/categories",
    asyncHandler(async (req, res) => {
      const name = v.string(req.body?.name, "Category name", { min: 2, max: 60 });
      const description = v.string(req.body?.description, "Description", { max: 300, required: false });
      const id = crypto.randomUUID();
      const slug = slugify(name);
      if (db.prepare("SELECT id FROM categories WHERE slug = ?").get(slug)) {
        throw ApiError.conflict("That category already exists.");
      }
      db.prepare(
        "INSERT INTO categories (id, name, slug, description, sort_order) VALUES (?, ?, ?, ?, ?)"
      ).run(id, name, slug, description, v.integer(req.body?.sortOrder ?? 99, "Sort order", { min: 0, max: 999 }));
      res.status(201).json(db.prepare("SELECT * FROM categories WHERE id = ?").get(id));
    })
  );

  router.patch(
    "/categories/:id",
    asyncHandler(async (req, res) => {
      const existing = db.prepare("SELECT * FROM categories WHERE id = ?").get(req.params.id);
      if (!existing) throw ApiError.notFound("Category not found.");
      const name = req.body?.name !== undefined ? v.string(req.body.name, "Category name", { min: 2, max: 60 }) : existing.name;
      const description =
        req.body?.description !== undefined
          ? v.string(req.body.description, "Description", { max: 300, required: false })
          : existing.description;
      db.prepare("UPDATE categories SET name = ?, description = ? WHERE id = ?").run(name, description, existing.id);
      res.json(db.prepare("SELECT * FROM categories WHERE id = ?").get(existing.id));
    })
  );

  // ---------- Orders ----------
  router.get(
    "/orders",
    asyncHandler(async (req, res) => {
      const status = req.query.status ? String(req.query.status) : null;
      const valid = ["pending_payment", "confirmed", "processing", "shipped", "out_for_delivery", "delivered", "cancelled"];
      if (status && !valid.includes(status)) throw ApiError.badRequest("Unknown order status filter.");

      const rows = status
        ? db
            .prepare(
              `SELECT o.*, u.name AS customer_name, u.email AS customer_email FROM orders o
               JOIN users u ON u.id = o.user_id WHERE o.status = ? ORDER BY o.created_at DESC LIMIT 200`
            )
            .all(status)
        : db
            .prepare(
              `SELECT o.*, u.name AS customer_name, u.email AS customer_email FROM orders o
               JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 200`
            )
            .all();

      res.json({
        orders: rows.map((row) => ({
          id: row.id,
          orderNumber: row.order_number,
          customer: { name: row.customer_name, email: row.customer_email },
          status: row.status,
          paymentStatus: row.payment_status,
          totalPaise: row.total_paise,
          createdAt: row.created_at,
        })),
      });
    })
  );

  router.get(
    "/orders/:id",
    asyncHandler(async (req, res) => {
      res.json(orders.getOrderDetail(db, req.params.id, { isAdmin: true }));
    })
  );

  router.patch(
    "/orders/:id/status",
    asyncHandler(async (req, res) => {
      const status = v.oneOf(req.body?.status, "Status", orderService.STATUS_FLOW);
      res.json(orders.advanceStatus(db, { orderId: req.params.id, status }));
    })
  );

  router.post(
    "/orders/:id/cancel",
    asyncHandler(async (req, res) => {
      const reason = v.string(req.body?.reason, "Reason", { min: 3, max: 300 });
      const order = await orders.cancelOrder(db, {
        orderId: req.params.id,
        isAdmin: true,
        reason,
        gateway,
      });
      res.json({ order });
    })
  );

  // ---------- Payments ----------
  router.get(
    "/payments",
    asyncHandler(async (_req, res) => {
      const rows = db
        .prepare(
          `SELECT p.*, o.order_number, o.user_id, u.email AS customer_email FROM payments p
           JOIN orders o ON o.id = p.order_id JOIN users u ON u.id = o.user_id
           ORDER BY p.created_at DESC LIMIT 200`
        )
        .all();
      res.json({
        payments: rows.map((row) => ({
          id: row.id,
          orderId: row.order_id,
          orderNumber: row.order_number,
          customerEmail: row.customer_email,
          provider: row.provider,
          providerOrderId: row.provider_order_id,
          providerPaymentId: row.provider_payment_id,
          amountPaise: row.amount_paise,
          status: row.status,
          method: row.method,
          signatureVerified: row.signature_verified === 1,
          createdAt: row.created_at,
        })),
      });
    })
  );

  return router;
}

module.exports = { createAdminRouter };
