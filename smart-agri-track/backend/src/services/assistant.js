/**
 * Smart Farming Assistant.
 *
 * Retrieval-based (keyword scoring over a curated knowledge base) with optional
 * application context supplied by the caller. It never queries the database, so one
 * user's assistant cannot reach another user's private records.
 *
 * Safety rules:
 *  - refuses specific chemical doses / disease diagnoses,
 *  - always recommends a qualified local expert when evidence is insufficient,
 *  - never claims to guarantee yield or profit.
 */
const { KNOWLEDGE_BASE, GREETING } = require("../data/knowledgeBase");

const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "do", "does", "how", "what", "when", "where", "why", "i", "my",
  "me", "you", "for", "to", "of", "in", "on", "and", "or", "can", "should", "with", "it", "this",
  "that", "be", "best", "please", "tell", "about", "give",
]);

const DOSE_PATTERN = /\b(dose|dosage|how much (pesticide|insecticide|fungicide|herbicide|urea|fertilizer|fertiliser)|ml per litre|gram per (litre|acre)|spray (schedule|dose))\b/i;
const DISEASE_PATTERN = /\b(disease|pest|fungus|fungal|blight|rot|mildew|wilt|aphid|borer|thrips|mite|insect|whitefly)\b/i;
// Visible symptom descriptions are not a diagnosis, so they always escalate.
const SYMPTOM_PATTERN = /(brown spots|black spots|yellow(ing)? leaves|leaves? (are )?(turning|going) yellow|curling|wilting|holes? in (the )?leaves|dying plants|rotting|white powder)/i;

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

function scoreEntry(entry, message, tokens) {
  const lower = message.toLowerCase();
  let score = 0;
  for (const keyword of entry.keywords) {
    if (keyword.includes(" ")) {
      if (lower.includes(keyword)) score += 4; // phrase match is a strong signal
    } else {
      const occurrences = tokens.filter((t) => t === keyword).length;
      score += occurrences * 2;
    }
  }
  for (const token of tokens) {
    if (entry.title.toLowerCase().includes(token)) score += 1;
  }
  return score;
}

function sanitizeContext(context) {
  if (!context || typeof context !== "object") return {};
  const safe = {};
  if (context.lastAnalysis && typeof context.lastAnalysis === "object") {
    const { topCrop, confidence, inputs } = context.lastAnalysis;
    const analysis = {};
    if (typeof topCrop === "string" && /^[a-z ]{2,40}$/i.test(topCrop)) analysis.topCrop = topCrop;
    if (typeof confidence === "number" && confidence >= 0 && confidence <= 1) analysis.confidence = confidence;
    if (inputs && typeof inputs === "object") {
      const numeric = {};
      for (const key of ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]) {
        if (typeof inputs[key] === "number" && Number.isFinite(inputs[key])) numeric[key] = inputs[key];
      }
      if (Object.keys(numeric).length) analysis.inputs = numeric;
    }
    if (Object.keys(analysis).length) safe.lastAnalysis = analysis;
  }
  if (context.weather && typeof context.weather === "object") {
    const w = context.weather;
    safe.weather = {};
    if (typeof w.temperatureC === "number") safe.weather.temperatureC = w.temperatureC;
    if (typeof w.humidityPct === "number") safe.weather.humidityPct = w.humidityPct;
    if (typeof w.description === "string") safe.weather.description = w.description.slice(0, 80);
    if (typeof w.locationLabel === "string") safe.weather.locationLabel = w.locationLabel.slice(0, 80);
  }
  if (typeof context.page === "string") safe.page = context.page.slice(0, 40);
  return safe;
}

function createAssistant() {
  return {
    reply(message, rawContext) {
      const text = String(message || "").trim();
      const context = sanitizeContext(rawContext);
      const tokens = tokenize(text);
      const lower = text.toLowerCase();

      if (!text) {
        return { reply: "Ask me about soil, irrigation, weather, crops, products or orders.", suggestions: [] };
      }

      // 1. Safety-critical intents take priority over everything else.
      if (DOSE_PATTERN.test(text)) {
        return {
          reply:
            "I can't give a specific pesticide or fertiliser dose. The correct product and rate depend on the crop, the pest, the growth stage and the approved label for your state. Please check the product label and confirm with your local Krishi Vigyan Kendra or agriculture officer. Always wear protective gear when handling or spraying chemicals.",
          suggestions: ["How do I read a soil test?", "Irrigation planning advice", "Where can I get local expert help?"],
          safetyEscalation: true,
        };
      }

      if ((DISEASE_PATTERN.test(text) || SYMPTOM_PATTERN.test(text)) && !/prevent|avoid|scout|inspect/i.test(text)) {
        return {
          reply:
            "I can't diagnose a crop disease or pest problem reliably from a chat description, and the wrong treatment can make it worse. Photograph the affected plants (close-up and whole plant), note whether symptoms start on older or newer leaves, and take a sample to your KVK or agriculture extension officer. Use only products registered for that crop and pest, and follow the label exactly.",
          suggestions: ["Pesticide safety basics", "Why are my leaves turning yellow?", "Where can I get local expert help?"],
          safetyEscalation: true,
        };
      }

      // 2. Contextual answers using data the user already has on screen.
      if (context.lastAnalysis && /(crop|recommend|soil|predict)/.test(lower)) {
        const parts = [
          `Your latest saved analysis recommended ${context.lastAnalysis.topCrop}` +
            (typeof context.lastAnalysis.confidence === "number"
              ? ` with ${Math.round(context.lastAnalysis.confidence * 100)}% model confidence`
              : "") +
            ".",
          "That score is the model's probability for the crop label, not a guarantee of yield.",
          "Before committing a season, confirm the choice with a soil test and your local extension officer.",
        ];
        if (context.inputs) {
          parts.push(
            `Inputs used: N ${context.inputs.N}, P ${context.inputs.P}, K ${context.inputs.K}, pH ${context.inputs.ph}, temperature ${context.inputs.temperature}°C, humidity ${context.inputs.humidity}%, rainfall ${context.inputs.rainfall} mm.`
          );
        }
        return { reply: parts.join(" "), suggestions: ["How does the model work?", "Crop rotation advice", "Irrigation planning advice"] };
      }

      if (context.weather && /(weather|rain|irrigat|humid|temperature|spray)/.test(lower)) {
        const w = context.weather;
        const bits = [];
        if (typeof w.temperatureC === "number") bits.push(`${w.temperatureC}°C`);
        if (typeof w.humidityPct === "number") bits.push(`${w.humidityPct}% humidity`);
        if (w.description) bits.push(w.description);
        return {
          reply:
            (bits.length ? `Current conditions${w.locationLabel ? ` at ${w.locationLabel}` : ""}: ${bits.join(", ")}. ` : "") +
            "Base irrigation on soil moisture at root depth, not only on the forecast. If rain is likely, postpone watering; if wind is strong, avoid spraying. Forecasts can change, so re-check before field operations.",
          suggestions: ["Irrigation planning advice", "How do I check soil moisture?", "Weather and disease risk"],
        };
      }

      // 3. Greeting / capability questions.
      if (GREETING.test(text)) {
        return {
          reply:
            "Hello. I can help with soil analysis, crop recommendations, weather, irrigation, crop care, products and orders. For a diagnosis of a disease or a chemical dose, I'll point you to a qualified local expert instead of guessing.",
          suggestions: ["How do I enter soil values?", "How does the crop model work?", "Track my order"],
        };
      }

      // 4. Knowledge base retrieval.
      const ranked = KNOWLEDGE_BASE.map((entry) => ({
        entry,
        score: scoreEntry(entry, text, tokens),
      })).sort((a, b) => b.score - a.score);

      const best = ranked[0];
      if (best && best.score >= 2) {
        return {
          reply: best.entry.answer,
          matchedTopic: best.entry.title,
          suggestions: ranked
            .slice(1, 4)
            .filter((r) => r.score > 0)
            .map((r) => r.entry.title),
        };
      }

      return {
        reply:
          "I don't have a reliable answer for that. I can help with soil values, crop recommendations, weather, irrigation, crop care, marketplace and orders. For anything specific to your field - a disease, a chemical dose, or an unusual symptom - please ask your local Krishi Vigyan Kendra or agriculture officer.",
        suggestions: ["What can you help with?", "How does the crop model work?", "Irrigation planning advice"],
        safetyEscalation: false,
      };
    },
  };
}

module.exports = { createAssistant, sanitizeContext };
