/** Product catalog queries and API serialization. */
const fs = require("fs");
const path = require("path");
const { ApiError } = require("../utils/errors");
const { PRODUCT_PHOTOS } = require("../data/productPhotos");

/** Bundled product photographs (see data/productPhotos.js for the licences). */
const PHOTO_DIR = path.join(__dirname, "..", "..", "assets", "products");
const photoExists = new Map();

function photoFor(productId) {
  const entry = PRODUCT_PHOTOS[productId];
  if (!entry) return null;
  if (!photoExists.has(productId)) {
    photoExists.set(productId, fs.existsSync(path.join(PHOTO_DIR, entry.file)));
  }
  return photoExists.get(productId) ? entry : null;
}

function photoPathFor(entry) {
  return path.join(PHOTO_DIR, entry.file);
}

const SORTS = {
  relevance: "p.name ASC",
  name_asc: "p.name ASC",
  price_asc: "p.price_paise ASC",
  price_desc: "p.price_paise DESC",
  newest: "p.created_at DESC",
  stock_desc: "p.stock DESC",
};

function imageUrlFor(productId) {
  // Photographed products use their real photo; anything without one (for example a
  // product added later through the admin API) falls back to the generated artwork.
  const suffix = photoFor(productId) ? "image" : "image.svg";
  return `/api/products/${encodeURIComponent(productId)}/${suffix}`;
}

function parseJson(text, fallback) {
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function toProduct(row, { includeInactive = false } = {}) {
  if (!row) return null;
  if (!includeInactive && row.is_active === 0) return null;

  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    slug: row.slug,
    description: row.description,
    pricePaise: row.price_paise,
    priceRupees: row.price_paise / 100,
    unit: row.unit,
    stock: row.stock,
    inStock: row.stock > 0,
    sellerName: row.seller_name,
    specifications: parseJson(row.specifications, {}),
    usageInfo: row.usage_info,
    safetyInfo: row.safety_info,
    isActive: row.is_active === 1,
    isSample: row.is_sample === 1,
    imageUrl: imageUrlFor(row.id),
    imageCredit: (() => {
      const photo = photoFor(row.id);
      if (!photo) return null;
      return {
        subject: photo.subject,
        license: photo.license,
        artist: photo.artist,
        source: photo.source,
      };
    })(),
    category: row.category_name
      ? { id: row.category_id, name: row.category_name, slug: row.category_slug }
      : { id: row.category_id, name: null, slug: null },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const BASE_SELECT = `
  SELECT p.*, c.name AS category_name, c.slug AS category_slug
  FROM products p
  JOIN categories c ON c.id = p.category_id
`;

function listCategories(db) {
  return db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS product_count
       FROM categories c ORDER BY c.sort_order ASC, c.name ASC`
    )
    .all()
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      productCount: c.product_count,
    }));
}

function listProducts(db, { q, category, sort = "relevance", minPricePaise, maxPricePaise, inStockOnly, limit = 24, offset = 0 } = {}) {
  const where = ["p.is_active = 1"];
  const params = [];

  if (q) {
    where.push("(LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(c.name) LIKE ?)");
    const like = `%${String(q).toLowerCase()}%`;
    params.push(like, like, like);
  }
  if (category) {
    where.push("(c.slug = ? OR c.id = ?)");
    params.push(category, category);
  }
  if (Number.isFinite(minPricePaise)) {
    where.push("p.price_paise >= ?");
    params.push(minPricePaise);
  }
  if (Number.isFinite(maxPricePaise)) {
    where.push("p.price_paise <= ?");
    params.push(maxPricePaise);
  }
  if (inStockOnly) where.push("p.stock > 0");

  const whereSql = `WHERE ${where.join(" AND ")}`;
  const orderSql = SORTS[sort] || SORTS.relevance;
  const safeLimit = Math.min(Math.max(Number(limit) || 24, 1), 48);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  const rows = db
    .prepare(`${BASE_SELECT} ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
    .all(...params, safeLimit, safeOffset);
  const { total } = db
    .prepare(`SELECT COUNT(*) AS total FROM products p JOIN categories c ON c.id = p.category_id ${whereSql}`)
    .get(...params);

  return { items: rows.map((r) => toProduct(r)), total, limit: safeLimit, offset: safeOffset };
}

function getProductRow(db, idOrSlug) {
  return db.prepare(`${BASE_SELECT} WHERE p.id = ? OR p.slug = ?`).get(idOrSlug, idOrSlug);
}

function getProduct(db, idOrSlug) {
  const product = toProduct(getProductRow(db, idOrSlug), { includeInactive: true });
  if (!product) throw ApiError.notFound("Product not found.");
  return product;
}

function relatedProducts(db, product, limit = 4) {
  return db
    .prepare(
      `${BASE_SELECT} WHERE p.category_id = ? AND p.id != ? AND p.is_active = 1
       ORDER BY (p.stock > 0) DESC, p.price_paise ASC LIMIT ?`
    )
    .all(product.category.id, product.id, limit)
    .map((r) => toProduct(r));
}

module.exports = {
  listCategories,
  listProducts,
  getProduct,
  getProductRow,
  relatedProducts,
  toProduct,
  imageUrlFor,
  photoFor,
  photoPathFor,
  PHOTO_DIR,
  SORTS,
};
