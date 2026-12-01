/** Small, dependency-free validation helpers used by the API routes. */

class ValidationError extends Error {
  constructor(message, details) {
    super(message);
    this.name = "ValidationError";
    this.status = 400;
    this.details = details;
  }
}

function string(value, field, { min = 1, max = 500, required = true } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) throw new ValidationError(`${field} is required.`, { field });
    return null;
  }
  if (typeof value !== "string") throw new ValidationError(`${field} must be text.`, { field });
  const trimmed = value.trim();
  if (trimmed.length < min) throw new ValidationError(`${field} must be at least ${min} characters.`, { field });
  if (trimmed.length > max) throw new ValidationError(`${field} must be at most ${max} characters.`, { field });
  return trimmed;
}

function email(value, field = "email") {
  const text = string(value, field, { max: 254 }).toLowerCase();
  // Deliberately simple but strict enough: one @, no spaces, a dot in the domain.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text)) {
    throw new ValidationError("Please enter a valid email address.", { field });
  }
  return text;
}

function number(value, field, { min = -Infinity, max = Infinity, required = true } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) throw new ValidationError(`${field} is required.`, { field });
    return null;
  }
  if (typeof value === "boolean") throw new ValidationError(`${field} must be a number.`, { field });
  const num = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(num)) throw new ValidationError(`${field} must be a number.`, { field });
  if (num < min || num > max) {
    throw new ValidationError(`${field} must be between ${min} and ${max}.`, { field, min, max });
  }
  return num;
}

function integer(value, field, opts = {}) {
  const num = number(value, field, opts);
  if (num !== null && !Number.isInteger(num)) {
    throw new ValidationError(`${field} must be a whole number.`, { field });
  }
  return num;
}

function oneOf(value, field, allowed) {
  if (!allowed.includes(value)) {
    throw new ValidationError(`${field} must be one of: ${allowed.join(", ")}.`, { field, allowed });
  }
  return value;
}

function boolean(value, fallback = undefined) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1 || value === "1") return true;
  if (value === "false" || value === 0 || value === "0") return false;
  throw new ValidationError("Expected a true/false value.");
}

function pincode(value, field = "pincode") {
  const text = string(value, field, { min: 6, max: 6 });
  if (!/^\d{6}$/.test(text)) throw new ValidationError("Pincode must be 6 digits.", { field });
  return text;
}

function phone(value, field = "phone", { required = true } = {}) {
  if (!required && (value === undefined || value === null || value === "")) return null;
  const text = string(value, field, { min: 6, max: 20 });
  if (!/^[+\d][\d\s-]{5,19}$/.test(text)) {
    throw new ValidationError("Please enter a valid phone number.", { field });
  }
  return text;
}

module.exports = { ValidationError, string, email, number, integer, oneOf, boolean, pincode, phone };
