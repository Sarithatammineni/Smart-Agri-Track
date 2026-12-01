/**
 * General crop reference used alongside model output.
 *
 * Source: compiled from public Indian agricultural extension material
 * (ICAR/KVK-style crop packages) and the feature ranges of the training dataset.
 * These are broad, national-level ranges, NOT region-specific validated recommendations.
 * Farmers should confirm with their local Krishi Vigyan Kendra / extension officer.
 */

const DISCLAIMER =
  "General reference information, not a farm-specific recommendation. Varieties, sowing windows and input needs vary by district, season and soil test results.";

const CROPS = [
  {
    name: "rice",
    displayName: "Rice (Paddy)",
    season: "Kharif (June-November); some regions grow a Rabi crop",
    durationDays: "100-150",
    waterNeed: "High - traditionally grown in flooded/puddled fields",
    ideal: { temperatureC: [20, 35], rainfallMm: [150, 300], ph: [5.5, 7.0] },
    notes: "Requires assured irrigation or dependable monsoon rainfall. Transplanting and direct-seeded methods differ in water use.",
  },
  {
    name: "maize",
    displayName: "Maize (Corn)",
    season: "Kharif and Rabi; also grown as a spring/summer crop",
    durationDays: "90-120",
    waterNeed: "Moderate",
    ideal: { temperatureC: [18, 32], rainfallMm: [50, 150], ph: [5.5, 7.5] },
    notes: "Responds well to well-drained loamy soil and balanced nutrition. Used for food, feed and industrial starch.",
  },
  {
    name: "chickpea",
    displayName: "Chickpea (Bengal gram)",
    season: "Rabi (October-March)",
    durationDays: "95-120",
    waterNeed: "Low to moderate - mostly rainfed",
    ideal: { temperatureC: [15, 25], rainfallMm: [30, 100], ph: [6.0, 8.0] },
    notes: "A pulse crop that fixes atmospheric nitrogen; avoid waterlogging, which causes root disease.",
  },
  {
    name: "kidneybeans",
    displayName: "Kidney beans (Rajma)",
    season: "Kharif in hills; Rabi in some plains areas",
    durationDays: "90-120",
    waterNeed: "Moderate",
    ideal: { temperatureC: [15, 25], rainfallMm: [60, 150], ph: [5.5, 7.0] },
    notes: "Sensitive to both drought and waterlogging; well-drained loam with organic matter is preferred.",
  },
  {
    name: "pigeonpeas",
    displayName: "Pigeon peas (Tur/Arhar)",
    season: "Kharif",
    durationDays: "150-200",
    waterNeed: "Low to moderate - drought tolerant",
    ideal: { temperatureC: [20, 35], rainfallMm: [60, 150], ph: [5.5, 8.0] },
    notes: "Deep-rooted pulse often intercropped with cotton or sorghum; good for soil nitrogen.",
  },
  {
    name: "mothbeans",
    displayName: "Moth beans",
    season: "Kharif, mainly in arid regions",
    durationDays: "60-90",
    waterNeed: "Very low - suited to dryland",
    ideal: { temperatureC: [25, 35], rainfallMm: [20, 70], ph: [6.5, 8.5] },
    notes: "Extremely drought tolerant; grown in sandy, low-rainfall areas of Rajasthan and Gujarat.",
  },
  {
    name: "mungbean",
    displayName: "Mung bean (Green gram)",
    season: "Kharif and summer",
    durationDays: "60-80",
    waterNeed: "Low",
    ideal: { temperatureC: [25, 35], rainfallMm: [30, 90], ph: [6.0, 7.5] },
    notes: "Short-duration pulse useful in rotations; avoid heavy rain at maturity to prevent pod damage.",
  },
  {
    name: "blackgram",
    displayName: "Black gram (Urad)",
    season: "Kharif; also grown in rice fallows",
    durationDays: "70-90",
    waterNeed: "Low to moderate",
    ideal: { temperatureC: [25, 35], rainfallMm: [40, 100], ph: [6.0, 7.5] },
    notes: "Often rotated with cereals; improves soil nitrogen and fits short windows.",
  },
  {
    name: "lentil",
    displayName: "Lentil (Masoor)",
    season: "Rabi",
    durationDays: "100-120",
    waterNeed: "Low",
    ideal: { temperatureC: [15, 25], rainfallMm: [30, 100], ph: [6.0, 8.0] },
    notes: "Cool-season pulse; tolerates moderate salinity but not waterlogging.",
  },
  {
    name: "pomegranate",
    displayName: "Pomegranate",
    season: "Perennial; main harvest 150-180 days after flowering",
    durationDays: "Perennial",
    waterNeed: "Low to moderate - drip irrigation recommended",
    ideal: { temperatureC: [20, 35], rainfallMm: [40, 100], ph: [6.0, 8.0] },
    notes: "Drought-hardy fruit crop; excessive rain and humidity increase fruit-splitting and disease risk.",
  },
  {
    name: "banana",
    displayName: "Banana",
    season: "Year-round planting; harvest 11-14 months later",
    durationDays: "330-420",
    waterNeed: "High - consistent irrigation needed",
    ideal: { temperatureC: [22, 35], rainfallMm: [100, 250], ph: [6.0, 7.5] },
    notes: "Heavy feeder; wind damage is a major risk, so sheltered fields are preferred.",
  },
  {
    name: "mango",
    displayName: "Mango",
    season: "Perennial; fruiting in summer",
    durationDays: "Perennial (3-5 years to first economic harvest)",
    waterNeed: "Moderate; reduced irrigation before flowering helps",
    ideal: { temperatureC: [24, 35], rainfallMm: [60, 200], ph: [5.5, 7.5] },
    notes: "Long-term orchard investment; flowering is sensitive to unseasonal rain and frost.",
  },
  {
    name: "grapes",
    displayName: "Grapes",
    season: "Perennial with pruning cycles",
    durationDays: "Perennial",
    waterNeed: "Moderate - drip irrigation typical",
    ideal: { temperatureC: [15, 30], rainfallMm: [40, 100], ph: [6.0, 7.5] },
    notes: "Requires careful canopy and disease management; humid rainy periods increase fungal pressure.",
  },
  {
    name: "watermelon",
    displayName: "Watermelon",
    season: "Summer (January-May depending on region)",
    durationDays: "80-100",
    waterNeed: "Moderate",
    ideal: { temperatureC: [22, 35], rainfallMm: [40, 100], ph: [6.0, 7.5] },
    notes: "Prefers sandy, well-drained soil and warm temperatures; sensitive to waterlogging.",
  },
  {
    name: "muskmelon",
    displayName: "Muskmelon",
    season: "Summer",
    durationDays: "75-90",
    waterNeed: "Moderate",
    ideal: { temperatureC: [22, 35], rainfallMm: [40, 80], ph: [6.0, 7.0] },
    notes: "Warm-season cucurbit; drip irrigation and mulching help manage moisture.",
  },
  {
    name: "apple",
    displayName: "Apple",
    season: "Temperate perennial",
    durationDays: "Perennial",
    waterNeed: "Moderate",
    ideal: { temperatureC: [10, 25], rainfallMm: [80, 200], ph: [5.5, 7.0] },
    notes: "Needs chilling hours; grown mainly in Himalayan states. Not suitable for warm plains.",
  },
  {
    name: "orange",
    displayName: "Orange",
    season: "Perennial (Ambia/Batmasi bahar cycles)",
    durationDays: "Perennial",
    waterNeed: "Moderate",
    ideal: { temperatureC: [20, 35], rainfallMm: [80, 200], ph: [5.5, 7.5] },
    notes: "Citrus orchards need well-drained soil; water stress at fruit set causes drop.",
  },
  {
    name: "papaya",
    displayName: "Papaya",
    season: "Year-round; first harvest about 9-12 months after planting",
    durationDays: "270-365",
    waterNeed: "Moderate to high",
    ideal: { temperatureC: [22, 35], rainfallMm: [100, 250], ph: [6.0, 7.0] },
    notes: "Very sensitive to waterlogging and strong wind; raised beds and drainage are important.",
  },
  {
    name: "coconut",
    displayName: "Coconut",
    season: "Perennial",
    durationDays: "Perennial (3-5 years to bearing)",
    waterNeed: "High - coastal humid climate",
    ideal: { temperatureC: [22, 35], rainfallMm: [100, 300], ph: [5.5, 8.0] },
    notes: "Long-term plantation crop for coastal/humid regions; moisture stress reduces nut yield.",
  },
  {
    name: "cotton",
    displayName: "Cotton",
    season: "Kharif",
    durationDays: "150-200",
    waterNeed: "Moderate",
    ideal: { temperatureC: [21, 35], rainfallMm: [50, 150], ph: [5.5, 8.5] },
    notes: "Black cotton soil is traditional; bollworm and sucking-pest pressure need monitoring and integrated pest management.",
  },
  {
    name: "jute",
    displayName: "Jute",
    season: "Kharif (pre-monsoon sowing)",
    durationDays: "100-120",
    waterNeed: "High - humid conditions",
    ideal: { temperatureC: [24, 35], rainfallMm: [150, 300], ph: [6.0, 7.5] },
    notes: "Fibre crop of eastern India; needs warm, humid weather and alluvial soil.",
  },
  {
    name: "coffee",
    displayName: "Coffee",
    season: "Perennial (shade-grown)",
    durationDays: "Perennial (3-4 years to bearing)",
    waterNeed: "Moderate to high",
    ideal: { temperatureC: [18, 28], rainfallMm: [100, 300], ph: [6.0, 7.5] },
    notes: "Grown in shaded hill tracts; requires well-distributed rainfall and cool nights.",
  },
];

const BY_NAME = new Map(CROPS.map((c) => [c.name, c]));

function getCropInfo(name) {
  const key = String(name || "").toLowerCase();
  const crop = BY_NAME.get(key);
  if (!crop) return null;
  return {
    ...crop,
    source: "Public agricultural extension material (ICAR/KVK-style packages) and the training dataset's feature ranges.",
    disclaimer: DISCLAIMER,
  };
}

function listCrops() {
  return CROPS.map((c) => getCropInfo(c.name));
}

module.exports = { listCrops, getCropInfo, CROP_DISCLAIMER: DISCLAIMER };
