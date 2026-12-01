/**
 * Idempotent seed data for the marketplace.
 *
 * All products below are clearly marked as SAMPLE catalogue entries: they use generic
 * product names and no invented certifications, approvals or merchant claims. Real
 * merchant inventory must be entered by an administrator through the admin APIs.
 */
const crypto = require("crypto");
const { openDatabase } = require("./index");

const CATEGORIES = [
  { id: "cat-seeds", name: "Seeds", slug: "seeds", description: "Field crop and vegetable seed packets.", sort: 1 },
  { id: "cat-fertilizers", name: "Fertilizers & Soil Amendments", slug: "fertilizers", description: "Straight, complex and soil amendment products.", sort: 2 },
  { id: "cat-crop-protection", name: "Crop Protection", slug: "crop-protection", description: "Permitted crop protection and pest-monitoring products.", sort: 3 },
  { id: "cat-irrigation", name: "Irrigation Equipment", slug: "irrigation", description: "Drip, sprinkler and water-lifting equipment.", sort: 4 },
  { id: "cat-tools", name: "Farming Tools", slug: "tools", description: "Hand tools and field implements.", sort: 5 },
  { id: "cat-machinery", name: "Machinery & Accessories", slug: "machinery", description: "Small farm machinery and accessories.", sort: 6 },
  { id: "cat-soil-testing", name: "Soil Testing Equipment", slug: "soil-testing", description: "Kits and meters for basic soil measurement.", sort: 7 },
  { id: "cat-organic", name: "Organic Farming Supplies", slug: "organic", description: "Compost, bio-fertilisers and organic inputs.", sort: 8 },
];

const SAFETY_PESTICIDE =
  "Sample listing. Use only products carrying a valid Central Insecticides Board registration for the crop and pest. Read the label, wear gloves and a mask, observe the pre-harvest interval, and keep away from children and animals. Do not mix or overdose.";
const SAFETY_FERTILIZER =
  "Sample listing. Store dry and away from feed and food. Apply according to a soil test recommendation; over-application of nitrogen can reduce yield and pollute water.";
const SAFETY_TOOL =
  "Sample listing. Follow the manufacturer's instructions, keep guards fitted, and disconnect power before servicing.";

const PRODUCTS = [
  { id: "prd-maize-seed", sku: "SEED-MAIZE-1KG", cat: "cat-seeds", name: "Hybrid Maize Seed (1 kg)", unit: "packet", price: 38000, stock: 140,
    description: "Sample hybrid maize seed packet for demonstration. Suitable for irrigated kharif planting in medium-duration windows.",
    specs: { PackSize: "1 kg", Crop: "Maize", SeedType: "Hybrid", "Approx. sowing": "Kharif / Rabi" },
    usage: "Sow at the spacing recommended on the packet for your region. Confirm the variety with your local agriculture officer before large-scale purchase.",
    safety: "Sample listing. Seed is treated as non-edible; store dry and away from food and feed. Check the lot number and germination percentage on the packet." },
  { id: "prd-paddy-seed", sku: "SEED-PADDY-5KG", cat: "cat-seeds", name: "Paddy Seed (5 kg)", unit: "bag", price: 65000, stock: 90,
    description: "Sample paddy seed bag. Intended for nursery raising and transplanting in assured-irrigation fields.",
    specs: { PackSize: "5 kg", Crop: "Rice", SeedType: "Certified sample", "Approx. duration": "120-135 days" },
    usage: "Raise a nursery about 3-4 weeks before transplanting. Maintain shallow water after establishment.",
    safety: "Sample listing. Check the lot number and germination percentage on the packet." },
  { id: "prd-tomato-seed", sku: "SEED-TOMATO-10G", cat: "cat-seeds", name: "Tomato Hybrid Seed (10 g)", unit: "packet", price: 24000, stock: 200,
    description: "Sample tomato hybrid seed packet for nursery sowing; suited to trellised cultivation.",
    specs: { PackSize: "10 g", Crop: "Tomato", SeedType: "Hybrid", "Approx. plants": "300-400" },
    usage: "Sow in trays, transplant at 4-5 true leaves, and stake plants to keep fruit off the soil.",
    safety: "Sample listing. Treat seed as non-edible; wash hands after handling." },
  { id: "prd-urea", sku: "FERT-UREA-50KG", cat: "cat-fertilizers", name: "Urea 46-0-0 (50 kg)", unit: "bag", price: 35000, stock: 160,
    description: "Sample straight nitrogen fertilizer listing (46% N). Commonly used as a top-dressing nitrogen source.",
    specs: { Nitrogen: "46%", PackSize: "50 kg", Form: "Granular" },
    usage: "Apply in split doses based on a soil test recommendation; incorporate or irrigate after application.",
    safety: SAFETY_FERTILIZER },
  { id: "prd-dap", sku: "FERT-DAP-50KG", cat: "cat-fertilizers", name: "DAP 18-46-0 (50 kg)", unit: "bag", price: 145000, stock: 85,
    description: "Sample di-ammonium phosphate listing, a phosphorus-rich basal fertilizer.",
    specs: { Nitrogen: "18%", Phosphorus: "46%", PackSize: "50 kg" },
    usage: "Usually applied as a basal dose at sowing; confirm the rate from your soil test.",
    safety: SAFETY_FERTILIZER },
  { id: "prd-mop", sku: "FERT-MOP-50KG", cat: "cat-fertilizers", name: "Muriate of Potash (50 kg)", unit: "bag", price: 90000, stock: 70,
    description: "Sample potassium chloride (MOP) fertilizer listing for potassium supplementation.",
    specs: { Potassium: "60% K2O", PackSize: "50 kg" },
    usage: "Apply as a basal or split dose per soil test. Avoid on crops sensitive to chloride without advice.",
    safety: SAFETY_FERTILIZER },
  { id: "prd-vermicompost", sku: "ORG-VERMI-25KG", cat: "cat-organic", name: "Vermicompost (25 kg)", unit: "bag", price: 42000, stock: 180,
    description: "Sample vermicompost listing for improving soil organic matter and structure.",
    specs: { PackSize: "25 kg", OrganicCarbon: "Varies by batch", Form: "Friable compost" },
    usage: "Incorporate into the topsoil before sowing, or use as a band application near the root zone.",
    safety: "Sample listing. Store under shade and keep moist; do not mix with fresh chemical fertilizer." },
  { id: "prd-neem-cake", sku: "ORG-NEEMCAKE-10KG", cat: "cat-organic", name: "Neem Cake (10 kg)", unit: "bag", price: 35000, stock: 120,
    description: "Sample neem cake listing used as an organic soil amendment and slow nutrient source.",
    specs: { PackSize: "10 kg", Form: "Granular cake", Source: "Neem" },
    usage: "Mix into soil before planting. Effectiveness varies with soil and pest pressure; it is not a substitute for integrated pest management.",
    safety: "Sample listing. Keep away from pets; wash hands after handling." },
  { id: "prd-neem-oil", sku: "CP-NEEMOIL-1L", cat: "cat-crop-protection", name: "Neem Oil 1500 ppm (1 L)", unit: "bottle", price: 32000, stock: 95,
    description: "Sample neem-based botanical crop protection listing. Often used in organic systems for soft-bodied pests.",
    specs: { Volume: "1 L", Azadirachtin: "1500 ppm", Form: "Emulsifiable concentrate" },
    usage: "Follow the label for dilution and timing. Spray in the evening to reduce leaf burn and avoid spraying before rain or in strong wind.",
    safety: SAFETY_PESTICIDE },
  { id: "prd-mancozeb", sku: "CP-MANCOZEB-500G", cat: "cat-crop-protection", name: "Mancozeb 75% WP (500 g)", unit: "pack", price: 33000, stock: 60,
    description: "Sample protective fungicide listing for demonstration. Not a diagnosis or a treatment recommendation for any specific crop.",
    specs: { Volume: "500 g", Formulation: "75% WP", "Mode of action": "Protective contact fungicide" },
    usage: "Use only if a qualified expert confirms the disease and the product is registered for that crop. Follow label rates exactly.",
    safety: SAFETY_PESTICIDE },
  { id: "prd-pheromone", sku: "CP-PHEROTRAP-10", cat: "cat-crop-protection", name: "Pheromone Trap Set (10 traps)", unit: "set", price: 45000, stock: 75,
    description: "Sample set of sticky pheromone traps for monitoring moth activity as part of integrated pest management.",
    specs: { Traps: "10", Lures: "10", Use: "Monitoring, not eradication" },
    usage: "Place traps above the canopy at the recommended density and check twice weekly. Rising catches signal the need to scout the field.",
    safety: "Sample listing. Keep lures sealed until use; store in a cool place." },
  { id: "prd-drip-kit", sku: "IRR-DRIP-HALFACRE", cat: "cat-irrigation", name: "Drip Irrigation Kit (0.5 acre)", unit: "kit", price: 680000, stock: 22,
    description: "Sample drip irrigation kit with inline laterals, filter and fittings for about 0.5 acre.",
    specs: { Coverage: "0.5 acre", LateralSpacing: "60 cm", Includes: "Filter, valve, laterals, fittings" },
    usage: "Install on a level layout with a working pressure regulator. Flush laterals periodically and clean the filter.",
    safety: SAFETY_TOOL },
  { id: "prd-sprinkler", sku: "IRR-SPRINKLER-10", cat: "cat-irrigation", name: "Sprinkler Head Set (10 pcs)", unit: "set", price: 125000, stock: 40,
    description: "Sample set of impact sprinkler heads for field irrigation.",
    specs: { Heads: "10", "Coverage per head": "About 10-12 m", Connection: "3/4 inch" },
    usage: "Space heads according to the manufacturer's overlap chart. Avoid irrigation in windy conditions and during the hottest part of the day.",
    safety: SAFETY_TOOL },
  { id: "prd-pump", sku: "IRR-PUMP-1HP", cat: "cat-irrigation", name: "Submersible Pump 1 HP", unit: "unit", price: 890000, stock: 12,
    description: "Sample 1 HP submersible pump listing for small farm water lifting.",
    specs: { Power: "1 HP", Type: "Submersible", Voltage: "Single phase 220 V" },
    usage: "Install with a proper starter and earthing. Match the pump head and discharge to your well depth and field requirement.",
    safety: SAFETY_TOOL },
  { id: "prd-khurpi", sku: "TOOL-KHURPI", cat: "cat-tools", name: "Hand Weeder (Khurpi)", unit: "piece", price: 26000, stock: 250,
    description: "Sample hand weeder with a steel blade for weeding and light soil loosening.",
    specs: { Material: "Forged steel blade, wooden handle", Length: "About 30 cm" },
    usage: "Use for shallow weeding around young plants; keep the blade sharp for less effort.",
    safety: SAFETY_TOOL },
  { id: "prd-spade", sku: "TOOL-SPADE", cat: "cat-tools", name: "Spade with Handle", unit: "piece", price: 48000, stock: 140,
    description: "Sample spade for digging, trenching and moving soil or compost.",
    specs: { Material: "Steel head, wooden handle", Length: "About 100 cm" },
    usage: "Keep the edge sharpened; avoid using it as a lever on hard rock.",
    safety: SAFETY_TOOL },
  { id: "prd-sprayer", sku: "MACH-KNAPSACK-16L", cat: "cat-machinery", name: "Battery Knapsack Sprayer (16 L)", unit: "unit", price: 295000, stock: 35,
    description: "Sample battery-operated knapsack sprayer for field spraying operations.",
    specs: { Tank: "16 L", Power: "12 V battery", Nozzles: "Adjustable" },
    usage: "Clean the tank after each use and never mix incompatible products. Wear protective equipment while spraying and while cleaning.",
    safety: SAFETY_PESTICIDE },
  { id: "prd-power-weeder", sku: "MACH-POWERWEEDER-2HP", cat: "cat-machinery", name: "Power Weeder 2 HP", unit: "unit", price: 2450000, stock: 5,
    description: "Sample 2 HP power weeder for inter-row weeding in row crops.",
    specs: { Power: "2 HP", Type: "Petrol", WorkingWidth: "About 40 cm" },
    usage: "Operate on level ground with guards fitted. Keep hands and feet clear of rotating parts.",
    safety: SAFETY_TOOL },
  { id: "prd-soil-kit", sku: "TEST-NPK-KIT", cat: "cat-soil-testing", name: "Soil Test Kit (NPK + pH, 50 tests)", unit: "kit", price: 185000, stock: 28,
    description: "Sample colorimetric soil test kit for approximate NPK and pH readings. Range-of-indication results are not laboratory grade.",
    specs: { Tests: "About 50", Measures: "N, P, K, pH", Method: "Colorimetric" },
    usage: "Collect a representative sample, follow the kit instructions and record the date. Use laboratory testing for decisions that involve large input purchases.",
    safety: "Sample listing. Reagents may irritate skin and eyes; keep out of reach of children." },
  { id: "prd-ph-meter", sku: "TEST-PHMETER", cat: "cat-soil-testing", name: "Digital Soil pH Meter", unit: "unit", price: 145000, stock: 45,
    description: "Sample handheld pH and moisture meter for quick field checks.",
    specs: { Measures: "pH, moisture", Probe: "Metal electrode", Power: "Button cell" },
    usage: "Calibrate at intervals and take readings at several spots. Clean the probe after use.",
    safety: SAFETY_TOOL },
  { id: "prd-biofert", sku: "ORG-AZOTO-1L", cat: "cat-organic", name: "Azotobacter Bio-fertilizer (1 L)", unit: "bottle", price: 29000, stock: 110,
    description: "Sample liquid bio-fertiliser listing containing Azotobacter for nitrogen mobilisation.",
    specs: { Volume: "1 L", Organism: "Azotobacter", ShelfLife: "Check bottle date" },
    usage: "Use before the expiry date and avoid mixing with chemical bactericides. Store away from direct sunlight.",
    safety: "Sample listing. Wash hands after handling; do not ingest." },
  { id: "prd-mulch", sku: "TOOL-MULCH-100M", cat: "cat-tools", name: "Mulching Sheet (100 micron, 100 m)", unit: "roll", price: 210000, stock: 18,
    description: "Sample black plastic mulching roll for moisture conservation and weed suppression in vegetable beds.",
    specs: { Thickness: "100 micron", Length: "100 m", Width: "1.2 m" },
    usage: "Lay the sheet tightly over raised beds, secure the edges and plant through punched holes. Remove and dispose of it responsibly after the season.",
    safety: "Sample listing. Plastic mulch must be removed from the field; do not burn it." },
];

function seedDatabase(db) {
  const insertCategory = db.prepare(
    `INSERT INTO categories (id, name, slug, description, sort_order) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(slug) DO UPDATE SET name = excluded.name, description = excluded.description`
  );
  const insertProduct = db.prepare(
    `INSERT INTO products (id, sku, category_id, name, slug, description, price_paise, unit, stock,
      seller_name, specifications, usage_info, safety_info, is_active, is_sample)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
     ON CONFLICT(id) DO NOTHING`
  );

  let productsCreated = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const category of CATEGORIES) {
      insertCategory.run(category.id, category.name, category.slug, category.description, category.sort);
    }
    for (const product of PRODUCTS) {
      const slug = product.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      const result = insertProduct.run(
        product.id,
        product.sku,
        product.cat,
        product.name,
        slug,
        product.description,
        product.price,
        product.unit,
        product.stock,
        "Sample catalog (Smart Agri Track)",
        JSON.stringify(product.specs),
        product.usage,
        product.safety
      );
      productsCreated += result.changes;
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return {
    categories: CATEGORIES.length,
    products: PRODUCTS.length,
    productsCreated,
  };
}

/** Creates an administrator account. Never derives the role from request data. */
function ensureAdmin(db, { email, password, name = "Administrator" }) {
  if (!email || !password) return null;
  const bcrypt = require("bcryptjs");
  const existing = db.prepare("SELECT * FROM users WHERE email = ?").get(email.toLowerCase());
  if (existing) {
    if (existing.role !== "admin") {
      db.prepare("UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        existing.id
      );
    }
    return { id: existing.id, email: existing.email, created: false };
  }
  const id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'admin')"
  ).run(id, name, email.toLowerCase(), bcrypt.hashSync(password, 10));
  return { id, email: email.toLowerCase(), created: true };
}

if (require.main === module) {
  const { config } = require("../config");
  const db = openDatabase();
  const result = seedDatabase(db);
  console.log(
    `Seeded ${result.categories} categories and ${result.products} sample products (${result.productsCreated} newly inserted).`
  );

  if (config.admin.email && config.admin.password) {
    const admin = ensureAdmin(db, {
      email: config.admin.email,
      password: config.admin.password,
      name: config.admin.name,
    });
    console.log(admin.created ? `Created admin ${admin.email}` : `Admin ${admin.email} already present`);
  } else {
    console.log("No ADMIN_EMAIL/ADMIN_PASSWORD set; no admin account created.");
  }
}

module.exports = { seedDatabase, ensureAdmin, CATEGORIES, PRODUCTS };
