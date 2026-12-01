/** Server-side cart. Prices are always read from the database, never from the client. */
const crypto = require("crypto");
const { config } = require("../config");
const { ApiError } = require("../utils/errors");
const { toProduct } = require("./catalog");

function getOrCreateCart(db, userId) {
  const existing = db.prepare("SELECT * FROM carts WHERE user_id = ?").get(userId);
  if (existing) return existing;

  const id = crypto.randomUUID();
  db.prepare("INSERT INTO carts (id, user_id) VALUES (?, ?)").run(id, userId);
  return db.prepare("SELECT * FROM carts WHERE id = ?").get(id);
}

function shippingFor(subtotalPaise) {
  if (subtotalPaise <= 0) return 0;
  if (subtotalPaise >= config.shipping.freeAbovePaise) return 0;
  return config.shipping.flatPaise;
}

function getCartView(db, userId) {
  const cart = getOrCreateCart(db, userId);
  const rows = db
    .prepare(
      `SELECT ci.id AS cart_item_id, ci.quantity, p.*, c.name AS category_name, c.slug AS category_slug
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       JOIN categories c ON c.id = p.category_id
       WHERE ci.cart_id = ?
       ORDER BY ci.created_at ASC`
    )
    .all(cart.id);

  const items = rows.map((row) => {
    const product = toProduct(row, { includeInactive: true });
    return {
      id: row.cart_item_id,
      productId: row.id,
      name: row.name,
      unit: row.unit,
      quantity: row.quantity,
      unitPricePaise: row.price_paise,
      lineTotalPaise: row.price_paise * row.quantity,
      stock: row.stock,
      inStock: row.stock > 0 && row.is_active === 1,
      isActive: row.is_active === 1,
      imageUrl: product.imageUrl,
      category: product.category,
      stockWarning:
        row.quantity > row.stock
          ? `Only ${row.stock} left in stock. Reduce the quantity to continue.`
          : !row.is_active
            ? "This product is no longer available."
            : null,
    };
  });

  const subtotalPaise = items.reduce((sum, item) => sum + item.lineTotalPaise, 0);
  const shippingPaise = shippingFor(subtotalPaise);
  const hasBlockingIssue = items.some((item) => item.stockWarning);

  return {
    id: cart.id,
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotalPaise,
    shippingPaise,
    totalPaise: subtotalPaise + shippingPaise,
    currency: "INR",
    freeShippingThresholdPaise: config.shipping.freeAbovePaise,
    hasBlockingIssue,
  };
}

function addItem(db, userId, productId, quantity) {
  const product = db.prepare("SELECT * FROM products WHERE id = ? AND is_active = 1").get(productId);
  if (!product) throw ApiError.notFound("Product not found or no longer available.");
  if (product.stock <= 0) throw ApiError.conflict("This product is out of stock.");

  const cart = getOrCreateCart(db, userId);
  const existing = db
    .prepare("SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ?")
    .get(cart.id, productId);
  const desired = (existing?.quantity || 0) + quantity;

  if (desired > product.stock) {
    throw ApiError.conflict(`Only ${product.stock} unit(s) of ${product.name} are in stock.`);
  }
  if (desired > 99) throw ApiError.badRequest("Maximum quantity per product is 99.");

  if (existing) {
    db.prepare("UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?").run(
      desired,
      new Date().toISOString(),
      existing.id
    );
  } else {
    db.prepare("INSERT INTO cart_items (id, cart_id, product_id, quantity) VALUES (?, ?, ?, ?)").run(
      crypto.randomUUID(),
      cart.id,
      productId,
      desired
    );
  }
  db.prepare("UPDATE carts SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), cart.id);
  return getCartView(db, userId);
}

function updateItem(db, userId, productId, quantity) {
  const cart = getOrCreateCart(db, userId);
  const item = db.prepare("SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ?").get(cart.id, productId);
  if (!item) throw ApiError.notFound("That product is not in your cart.");

  const product = db.prepare("SELECT * FROM products WHERE id = ?").get(productId);
  if (quantity > (product?.stock ?? 0)) {
    throw ApiError.conflict(`Only ${product?.stock ?? 0} unit(s) in stock.`);
  }

  db.prepare("UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?").run(
    quantity,
    new Date().toISOString(),
    item.id
  );
  return getCartView(db, userId);
}

function removeItem(db, userId, productId) {
  const cart = getOrCreateCart(db, userId);
  db.prepare("DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?").run(cart.id, productId);
  return getCartView(db, userId);
}

function clearCart(db, userId) {
  const cart = getOrCreateCart(db, userId);
  db.prepare("DELETE FROM cart_items WHERE cart_id = ?").run(cart.id);
  return getCartView(db, userId);
}

module.exports = { getOrCreateCart, getCartView, addItem, updateItem, removeItem, clearCart, shippingFor };
