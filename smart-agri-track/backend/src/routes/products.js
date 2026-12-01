const express = require("express");
const { asyncHandler, ApiError } = require("../utils/errors");
const {
  listCategories,
  listProducts,
  getProduct,
  relatedProducts,
  photoFor,
  photoPathFor,
  SORTS,
} = require("../services/catalog");

const CATEGORY_COLORS = {
  seeds: ["#4B6B3A", "#DCE8CF"],
  fertilizers: ["#6B5B2E", "#F0E7C8"],
  "crop-protection": ["#7A3B2A", "#F3DFD6"],
  irrigation: ["#2C5D78", "#D6E8F1"],
  tools: ["#4A4A4A", "#E4E4E4"],
  machinery: ["#3F4B52", "#DDE4E7"],
  "soil-testing": ["#5D4B78", "#E7E0F1"],
  organic: ["#3F6B45", "#DDF0DF"],
};

function escapeXml(text) {
  return String(text).replace(/[<>&'"]/g, (ch) => {
    return { "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[ch];
  });
}

function createProductsRouter({ db }) {
  const router = express.Router();

  router.get("/categories", (_req, res) => {
    res.json({ categories: listCategories(db) });
  });

  // Public catalog browsing (guests can browse; ordering requires auth).
  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const sort = req.query.sort ? String(req.query.sort) : "relevance";
      if (!SORTS[sort]) {
        throw ApiError.badRequest(`sort must be one of: ${Object.keys(SORTS).join(", ")}`);
      }
      const limit = req.query.limit ? Number(req.query.limit) : 24;
      const offset = req.query.offset ? Number(req.query.offset) : 0;

      res.json(
        listProducts(db, {
          q: req.query.q ? String(req.query.q).slice(0, 80) : undefined,
          category: req.query.category ? String(req.query.category).slice(0, 60) : undefined,
          sort,
          minPricePaise: req.query.minPricePaise ? Number(req.query.minPricePaise) : undefined,
          maxPricePaise: req.query.maxPricePaise ? Number(req.query.maxPricePaise) : undefined,
          inStockOnly: req.query.inStock === "true",
          limit,
          offset,
        })
      );
    })
  );

  // Real photograph for products that ship with one.
  router.get(
    "/:id/image",
    asyncHandler(async (req, res) => {
      const product = getProduct(db, req.params.id);
      const photo = photoFor(product.id);
      if (!photo) {
        // No photo bundled for this product (e.g. added through the admin API).
        return res.redirect(302, `/api/products/${encodeURIComponent(product.id)}/image.svg`);
      }
      res.set("Cache-Control", "public, max-age=604800, immutable");
      res.type("image/jpeg").sendFile(photoPathFor(photo));
    })
  );

  // Generated artwork, used for products without a bundled photograph.
  router.get(
    "/:id/image.svg",
    asyncHandler(async (req, res) => {
      const product = getProduct(db, req.params.id);
      const [ink, background] = CATEGORY_COLORS[product.category.slug] || CATEGORY_COLORS.tools;
      const initials = product.name
        .split(/\s+/)
        .filter((w) => /[A-Za-z]/.test(w))
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join("");

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320" role="img" aria-label="${escapeXml(product.name)}">
  <rect width="480" height="320" fill="${background}"/>
  <circle cx="392" cy="60" r="90" fill="${ink}" opacity="0.08"/>
  <text x="40" y="150" font-family="Georgia, serif" font-size="64" font-weight="700" fill="${ink}">${escapeXml(initials)}</text>
  <text x="40" y="200" font-family="Arial, sans-serif" font-size="19" fill="${ink}">${escapeXml(product.category.name)}</text>
  <text x="40" y="238" font-family="Arial, sans-serif" font-size="14" fill="${ink}" opacity="0.75">Placeholder image</text>
</svg>`;

      res.type("image/svg+xml").set("Cache-Control", "public, max-age=86400").send(svg);
    })
  );

  router.get(
    "/:id/related",
    asyncHandler(async (req, res) => {
      const product = getProduct(db, req.params.id);
      res.json({ items: relatedProducts(db, product) });
    })
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      res.json(getProduct(db, req.params.id));
    })
  );

  return router;
}

module.exports = { createProductsRouter };
