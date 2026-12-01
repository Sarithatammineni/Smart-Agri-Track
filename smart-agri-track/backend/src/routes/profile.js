const express = require("express");
const crypto = require("crypto");
const { asyncHandler, ApiError } = require("../utils/errors");
const { requireAuth, publicUser } = require("../middleware/auth");
const v = require("../utils/validate");

function toFarm(row) {
  return {
    id: row.id,
    name: row.name,
    village: row.village,
    district: row.district,
    state: row.state,
    latitude: row.latitude,
    longitude: row.longitude,
    areaAcres: row.area_acres,
    soilType: row.soil_type,
    preferredCrops: row.preferred_crops ? row.preferred_crops.split(",").map((s) => s.trim()).filter(Boolean) : [],
    alertsEnabled: row.alerts_enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toAddress(row) {
  return {
    id: row.id,
    label: row.label,
    recipientName: row.recipient_name,
    phone: row.phone,
    line1: row.line1,
    line2: row.line2,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    isDefault: row.is_default === 1,
  };
}

function farmPayload(body) {
  return {
    name: v.string(body?.name, "Farm name", { min: 2, max: 80 }),
    village: v.string(body?.village, "Village", { min: 1, max: 80, required: false }),
    district: v.string(body?.district, "District", { min: 1, max: 80, required: false }),
    state: v.string(body?.state, "State", { min: 1, max: 80, required: false }),
    latitude: v.number(body?.latitude, "Latitude", { min: -90, max: 90, required: false }),
    longitude: v.number(body?.longitude, "Longitude", { min: -180, max: 180, required: false }),
    areaAcres: v.number(body?.areaAcres, "Area", { min: 0, max: 100000, required: false }),
    soilType: v.string(body?.soilType, "Soil type", { min: 1, max: 40, required: false }),
    preferredCrops: Array.isArray(body?.preferredCrops)
      ? body.preferredCrops.slice(0, 10).map((c) => v.string(c, "Preferred crop", { max: 40 })).join(",")
      : null,
    alertsEnabled: v.boolean(body?.alertsEnabled, true) ? 1 : 0,
  };
}

function addressPayload(body) {
  return {
    label: v.string(body?.label, "Label", { min: 1, max: 30, required: false }) || "Home",
    recipientName: v.string(body?.recipientName, "Recipient name", { min: 2, max: 80 }),
    phone: v.phone(body?.phone, "Phone", { required: true }),
    line1: v.string(body?.line1, "Address line 1", { min: 5, max: 160 }),
    line2: v.string(body?.line2, "Address line 2", { min: 1, max: 160, required: false }),
    city: v.string(body?.city, "City", { min: 2, max: 80 }),
    state: v.string(body?.state, "State", { min: 2, max: 80 }),
    pincode: v.pincode(body?.pincode),
    isDefault: v.boolean(body?.isDefault, false) ? 1 : 0,
  };
}

function createProfileRouter({ db }) {
  const router = express.Router();

  router.get(
    "/",
    requireAuth,
    asyncHandler(async (req, res) => {
      const farms = db.prepare("SELECT * FROM farms WHERE user_id = ? ORDER BY created_at ASC").all(req.user.id);
      const addresses = db
        .prepare("SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at ASC")
        .all(req.user.id);
      res.json({
        user: publicUser(req.user),
        farms: farms.map(toFarm),
        addresses: addresses.map(toAddress),
      });
    })
  );

  // ---------- Farms ----------
  const farms = express.Router();

  farms.get(
    "/",
    requireAuth,
    asyncHandler(async (req, res) => {
      res.json(db.prepare("SELECT * FROM farms WHERE user_id = ? ORDER BY created_at ASC").all(req.user.id).map(toFarm));
    })
  );

  farms.post(
    "/",
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = farmPayload(req.body);
      const count = db.prepare("SELECT COUNT(*) AS n FROM farms WHERE user_id = ?").get(req.user.id).n;
      if (count >= 10) throw ApiError.badRequest("You can save up to 10 farm profiles.");

      const id = crypto.randomUUID();
      db.prepare(
        `INSERT INTO farms (id, user_id, name, village, district, state, latitude, longitude, area_acres,
          soil_type, preferred_crops, alerts_enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        req.user.id,
        data.name,
        data.village,
        data.district,
        data.state,
        data.latitude,
        data.longitude,
        data.areaAcres,
        data.soilType,
        data.preferredCrops,
        data.alertsEnabled
      );
      res.status(201).json(toFarm(db.prepare("SELECT * FROM farms WHERE id = ?").get(id)));
    })
  );

  farms.patch(
    "/:id",
    requireAuth,
    asyncHandler(async (req, res) => {
      const existing = db.prepare("SELECT * FROM farms WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
      if (!existing) throw ApiError.notFound("Farm not found.");
      const data = farmPayload({ ...toFarm(existing), ...req.body });
      db.prepare(
        `UPDATE farms SET name = ?, village = ?, district = ?, state = ?, latitude = ?, longitude = ?,
         area_acres = ?, soil_type = ?, preferred_crops = ?, alerts_enabled = ?, updated_at = ? WHERE id = ?`
      ).run(
        data.name,
        data.village,
        data.district,
        data.state,
        data.latitude,
        data.longitude,
        data.areaAcres,
        data.soilType,
        data.preferredCrops,
        data.alertsEnabled,
        new Date().toISOString(),
        req.params.id
      );
      res.json(toFarm(db.prepare("SELECT * FROM farms WHERE id = ?").get(req.params.id)));
    })
  );

  farms.delete(
    "/:id",
    requireAuth,
    asyncHandler(async (req, res) => {
      const result = db.prepare("DELETE FROM farms WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
      if (result.changes !== 1) throw ApiError.notFound("Farm not found.");
      res.json({ deleted: true });
    })
  );

  // ---------- Addresses ----------
  const addresses = express.Router();

  addresses.get(
    "/",
    requireAuth,
    asyncHandler(async (req, res) => {
      res.json(
        db
          .prepare("SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at ASC")
          .all(req.user.id)
          .map(toAddress)
      );
    })
  );

  addresses.post(
    "/",
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = addressPayload(req.body);
      const count = db.prepare("SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?").get(req.user.id).n;
      if (count >= 10) throw ApiError.badRequest("You can save up to 10 addresses.");

      const id = crypto.randomUUID();
      if (data.isDefault || count === 0) {
        db.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(req.user.id);
        data.isDefault = 1;
      }
      db.prepare(
        `INSERT INTO addresses (id, user_id, label, recipient_name, phone, line1, line2, city, state, pincode, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        req.user.id,
        data.label,
        data.recipientName,
        data.phone,
        data.line1,
        data.line2,
        data.city,
        data.state,
        data.pincode,
        data.isDefault
      );
      res.status(201).json(toAddress(db.prepare("SELECT * FROM addresses WHERE id = ?").get(id)));
    })
  );

  addresses.patch(
    "/:id",
    requireAuth,
    asyncHandler(async (req, res) => {
      const existing = db.prepare("SELECT * FROM addresses WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
      if (!existing) throw ApiError.notFound("Address not found.");
      const data = addressPayload({ ...toAddress(existing), ...req.body });
      if (data.isDefault) {
        db.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(req.user.id);
      }
      db.prepare(
        `UPDATE addresses SET label = ?, recipient_name = ?, phone = ?, line1 = ?, line2 = ?, city = ?, state = ?,
         pincode = ?, is_default = ?, updated_at = ? WHERE id = ?`
      ).run(
        data.label,
        data.recipientName,
        data.phone,
        data.line1,
        data.line2,
        data.city,
        data.state,
        data.pincode,
        data.isDefault,
        new Date().toISOString(),
        req.params.id
      );
      res.json(toAddress(db.prepare("SELECT * FROM addresses WHERE id = ?").get(req.params.id)));
    })
  );

  addresses.delete(
    "/:id",
    requireAuth,
    asyncHandler(async (req, res) => {
      const result = db.prepare("DELETE FROM addresses WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
      if (result.changes !== 1) throw ApiError.notFound("Address not found.");
      res.json({ deleted: true });
    })
  );

  return { router, farms, addresses, toAddress, toFarm };
}

module.exports = { createProfileRouter, toAddress, toFarm };
