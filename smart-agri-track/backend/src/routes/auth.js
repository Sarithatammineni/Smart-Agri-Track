const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { asyncHandler, ApiError } = require("../utils/errors");
const { signToken, publicUser, requireAuth } = require("../middleware/auth");
const v = require("../utils/validate");
const { config } = require("../config");

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function createAuthRouter({ db, emailService }) {
  const router = express.Router();

  // POST /api/auth/signup - role is always "farmer"; admin accounts are created via CLI.
  router.post(
    "/signup",
    asyncHandler(async (req, res) => {
      const name = v.string(req.body?.name, "Full name", { min: 2, max: 80 });
      const email = v.email(req.body?.email);
      const password = v.string(req.body?.password, "Password", { min: 8, max: 128 });
      const phone = v.phone(req.body?.phone, "Phone", { required: false });

      const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
      if (exists) throw ApiError.conflict("An account with this email already exists.");

      const id = crypto.randomUUID();
      const passwordHash = await bcrypt.hash(password, 10);
      db.prepare(
        "INSERT INTO users (id, name, email, password_hash, phone, role) VALUES (?, ?, ?, ?, ?, 'farmer')"
      ).run(id, name, email, passwordHash, phone);

      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      res.status(201).json({ token: signToken(user), user: publicUser(user) });
    })
  );

  // POST /api/auth/login
  router.post(
    "/login",
    asyncHandler(async (req, res) => {
      const email = v.email(req.body?.email);
      const password = v.string(req.body?.password, "Password", { min: 1, max: 128 });

      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      // Compare against a dummy hash when the user is unknown to keep timing similar.
      const hash = user?.password_hash || "$2a$10$C6UzMDM.H6dfI/f/IKcEe.5r5F5S5S5S5S5S5S5S5S5S5S5S5S5S5";
      const valid = await bcrypt.compare(password, hash);
      if (!user || !valid) throw ApiError.unauthorized("Invalid email or password.");

      res.json({ token: signToken(user), user: publicUser(user) });
    })
  );

  router.get("/me", requireAuth, (req, res) => {
    res.json(publicUser(req.user));
  });

  // PATCH /api/auth/me - basic profile fields (farm details live under /api/farms)
  router.patch(
    "/me",
    requireAuth,
    asyncHandler(async (req, res) => {
      const updates = {};
      if (req.body?.name !== undefined) {
        updates.name = v.string(req.body.name, "Full name", { min: 2, max: 80 });
      }
      if (req.body?.phone !== undefined) {
        updates.phone = v.phone(req.body.phone, "Phone", { required: false });
      }
      if (!Object.keys(updates).length) throw ApiError.badRequest("No supported fields to update.");

      updates.updated_at = new Date().toISOString();
      const fields = Object.keys(updates);
      db.prepare(`UPDATE users SET ${fields.map((f) => `${f} = ?`).join(", ")} WHERE id = ?`).run(
        ...fields.map((f) => updates[f]),
        req.user.id
      );
      res.json(publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id)));
    })
  );

  // POST /api/auth/change-password
  router.post(
    "/change-password",
    requireAuth,
    asyncHandler(async (req, res) => {
      const current = v.string(req.body?.currentPassword, "Current password", { min: 1, max: 128 });
      const next = v.string(req.body?.newPassword, "New password", { min: 8, max: 128 });

      const valid = await bcrypt.compare(current, req.user.password_hash);
      if (!valid) throw ApiError.badRequest("Your current password is incorrect.");

      const hash = await bcrypt.hash(next, 10);
      db.prepare(
        "UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?"
      ).run(hash, new Date().toISOString(), req.user.id);

      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
      res.json({ message: "Password updated. Other sessions have been signed out.", token: signToken(user) });
    })
  );

  // POST /api/auth/forgot-password - always returns the same message (no account enumeration).
  router.post(
    "/forgot-password",
    asyncHandler(async (req, res) => {
      const email = v.email(req.body?.email);
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      const generic = {
        message: "If an account with that email exists, a password reset link has been sent.",
      };

      if (!user) return res.json(generic);

      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      db.prepare(
        "INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)"
      ).run(crypto.randomUUID(), user.id, hashToken(token), expiresAt);

      const link = `${config.appBaseUrl}/reset-password?token=${token}`;
      const delivery = await emailService
        .send({
          to: user.email,
          subject: "Reset your Smart Agri Track password",
          text: `Use this link within 30 minutes to reset your password:\n\n${link}\n\nIf you did not request this, ignore this email.`,
        })
        .catch((err) => ({ sent: false, reason: err.message }));

      console.log(`[auth] Password reset requested for ${user.email}; email delivered: ${delivery.sent}`);

      // Local development convenience when SMTP is not configured - never in production.
      if (!delivery.sent && !config.isProduction) {
        return res.json({ ...generic, devResetToken: token });
      }
      res.json(generic);
    })
  );

  // POST /api/auth/reset-password
  router.post(
    "/reset-password",
    asyncHandler(async (req, res) => {
      const token = v.string(req.body?.token, "Reset token", { min: 20, max: 200 });
      const password = v.string(req.body?.newPassword, "New password", { min: 8, max: 128 });

      const record = db
        .prepare("SELECT * FROM password_reset_tokens WHERE token_hash = ?")
        .get(hashToken(token));
      if (!record || record.used_at) throw ApiError.badRequest("This reset link is invalid or already used.");
      if (new Date(record.expires_at).getTime() < Date.now()) {
        throw ApiError.badRequest("This reset link has expired. Request a new one.");
      }

      const hash = await bcrypt.hash(password, 10);
      const now = new Date().toISOString();
      db.prepare(
        "UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?"
      ).run(hash, now, record.user_id);
      db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?").run(now, record.id);

      res.json({ message: "Password reset. You can now log in." });
    })
  );

  return router;
}

module.exports = { createAuthRouter };
