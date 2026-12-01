/**
 * Client for the Python/scikit-learn crop recommendation service.
 * The model itself lives in /ml; this module only speaks HTTP to it.
 */
const { config } = require("../config");
const { ApiError } = require("../utils/errors");

const FEATURES = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"];

function createMlClient({ baseUrl = config.ml.url, timeoutMs = config.ml.timeoutMs, fetchImpl = fetch } = {}) {
  async function request(path, options = {}) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
        headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      });
    } catch (err) {
      const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
      throw ApiError.unavailable(
        timedOut
          ? "The crop recommendation service timed out. Please try again."
          : "The crop recommendation service is unavailable. Start it with `npm run ml` (see README).",
        { code: timedOut ? "ml_timeout" : "ml_unreachable" }
      );
    }

    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = { detail: text };
    }

    if (response.status === 422) {
      throw ApiError.badRequest("One or more soil values are outside the accepted range.", {
        code: "invalid_soil_input",
        providerDetail: body?.detail,
      });
    }
    if (response.status === 503) {
      throw ApiError.unavailable("The crop model is not loaded. Train it with `python ml/train/train.py`.");
    }
    if (!response.ok) {
      throw ApiError.unavailable("The crop recommendation service returned an error.", {
        code: "ml_error",
        status: response.status,
      });
    }
    return body;
  }

  return {
    async predict(values) {
      const payload = {};
      for (const feature of FEATURES) payload[feature] = Number(values[feature]);
      return request("/predict", { method: "POST", body: JSON.stringify(payload) });
    },
    async info() {
      return request("/model-info", { method: "GET" });
    },
    async health() {
      return request("/health", { method: "GET" });
    },
  };
}

module.exports = { createMlClient, FEATURES };
