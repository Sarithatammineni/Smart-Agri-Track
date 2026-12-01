const jwt = require("jsonwebtoken");
const { config } = require("../config");
const { ApiError } = require("../utils/errors");

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, tv: user.token_version },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    createdAt: row.created_at,
  };
}

function attachUser(db) {
  return (req, _res, next) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) return next();

    const token = header.slice(7).trim();
    try {
      const payload = jwt.verify(token, config.jwt.secret);
      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.sub);
      if (!user) return next();
      // Password changes bump token_version, invalidating older tokens.
      if (Number(payload.tv) !== Number(user.token_version)) return next();
      req.user = user;
    } catch {
      /* invalid/expired token: treated as anonymous */
    }
    next();
  };
}

function requireAuth(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized("Please log in to continue."));
  next();
}

function requireAdmin(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized("Please log in to continue."));
  if (req.user.role !== "admin") {
    return next(ApiError.forbidden("Administrator access is required for this action."));
  }
  next();
}

module.exports = { signToken, publicUser, attachUser, requireAuth, requireAdmin };
