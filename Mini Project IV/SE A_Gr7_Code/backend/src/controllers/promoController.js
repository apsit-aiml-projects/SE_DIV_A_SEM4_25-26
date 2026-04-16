import { query } from "../config/db.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";

// ============================================
// PROMO CODE MANAGEMENT
// ============================================

export const validatePromoCode = asyncHandler(async (req, res) => {
  const { code, orderAmount } = req.body;

  if (!code || !orderAmount) {
    throw new ApiError(400, "Promo code and order amount are required");
  }

  const promoCode = await validatePromoCodeService(code, orderAmount);

  if (!promoCode) {
    return res.json({ valid: false, message: "Invalid or expired promo code" });
  }

  const discountAmount = calculateDiscount(promoCode, orderAmount);

  res.json({
    valid: true,
    code: promoCode.code,
    description: promoCode.description,
    discountType: promoCode.discount_type,
    discountValue: promoCode.discount_value,
    discountAmount,
    finalAmount: orderAmount - discountAmount
  });
});

export const createPromoCode = asyncHandler(async (req, res) => {
  const {
    code,
    description,
    discountType,
    discountValue,
    minOrderAmount = 0,
    maxDiscountAmount,
    usageLimit,
    validFrom,
    validUntil,
    applicableCategories
  } = req.body;

  // Validate required fields
  if (!code || !description || !discountType || !discountValue || !validFrom || !validUntil) {
    throw new ApiError(400, "Missing required fields");
  }

  // Validate discount type
  if (!['percentage', 'fixed_amount'].includes(discountType)) {
    throw new ApiError(400, "Invalid discount type");
  }

  // Check if code already exists
  const [existing] = await query("SELECT id FROM promo_codes WHERE code = ?", [code]);
  if (existing) {
    throw new ApiError(409, "Promo code already exists");
  }

  const result = await query(
    `INSERT INTO promo_codes (
      code, description, discount_type, discount_value, min_order_amount,
      max_discount_amount, usage_limit, valid_from, valid_until, applicable_categories
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      code, description, discountType, discountValue, minOrderAmount,
      maxDiscountAmount || null, usageLimit || null, validFrom, validUntil,
      applicableCategories ? JSON.stringify(applicableCategories) : null
    ]
  );

  res.status(201).json({
    id: result.insertId,
    code,
    message: "Promo code created successfully"
  });
});

export const getPromoCodes = asyncHandler(async (req, res) => {
  const promoCodes = await query(
    `SELECT id, code, description, discount_type, discount_value, min_order_amount,
            max_discount_amount, usage_limit, used_count, valid_from, valid_until,
            is_active, applicable_categories, created_at
     FROM promo_codes ORDER BY created_at DESC`
  );

  res.json(promoCodes.map(code => ({
    ...code,
    applicableCategories: code.applicable_categories ? JSON.parse(code.applicable_categories) : null
  })));
});

export const updatePromoCode = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const updates = req.body;

  // Remove fields that shouldn't be updated
  delete updates.id;
  delete updates.created_at;

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, "No fields to update");
  }

  // Build dynamic update query
  const fields = Object.keys(updates);
  const values = Object.values(updates);
  const setClause = fields.map(field => `${field} = ?`).join(', ');

  values.push(id); // Add ID for WHERE clause

  await query(`UPDATE promo_codes SET ${setClause} WHERE id = ?`, values);

  res.json({ message: "Promo code updated successfully" });
});

export const deletePromoCode = asyncHandler(async (req, res) => {
  const { id } = req.params;

  await query("DELETE FROM promo_codes WHERE id = ?", [id]);

  res.json({ message: "Promo code deleted successfully" });
});

// ============================================
// BILLING SETTINGS MANAGEMENT
// ============================================

export const getBillingSettings = asyncHandler(async (req, res) => {
  const settings = await query("SELECT setting_key, setting_value, description FROM billing_settings");

  const settingsMap = {};
  settings.forEach(setting => {
    settingsMap[setting.setting_key] = {
      value: setting.setting_value,
      description: setting.description
    };
  });

  res.json(settingsMap);
});

export const updateBillingSettings = asyncHandler(async (req, res) => {
  const updates = req.body;

  for (const [key, value] of Object.entries(updates)) {
    await query(
      "UPDATE billing_settings SET setting_value = ? WHERE setting_key = ?",
      [value, key]
    );
  }

  res.json({ message: "Billing settings updated successfully" });
});

// ============================================
// NOTIFICATIONS
// ============================================

export const getNotifications = asyncHandler(async (req, res) => {
  const { limit = 20, offset = 0 } = req.query;

  const notifications = await query(
    `SELECT id, type, title, message, data, is_read, created_at
     FROM notifications
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`,
    [req.user.id, limit, offset]
  );

  res.json(notifications.map(notification => ({
    ...notification,
    data: notification.data ? JSON.parse(notification.data) : null
  })));
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const { id } = req.params;

  await query(
    "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
    [id, req.user.id]
  );

  res.json({ message: "Notification marked as read" });
});

// ============================================
// HELPER FUNCTIONS
// ============================================

const validatePromoCodeService = async (code, orderAmount) => {
  const [promoCode] = await query(
    `SELECT * FROM promo_codes
     WHERE code = ? AND is_active = 1
     AND valid_from <= datetime('now') AND valid_until >= datetime('now')
     AND (usage_limit IS NULL OR used_count < usage_limit)`,
    [code]
  );

  if (!promoCode) return null;

  // Check minimum order amount
  if (orderAmount < promoCode.min_order_amount) return null;

  return promoCode;
};

const calculateDiscount = (promoCode, orderAmount) => {
  let discountAmount = 0;

  if (promoCode.discount_type === 'percentage') {
    discountAmount = orderAmount * (promoCode.discount_value / 100);
  } else if (promoCode.discount_type === 'fixed_amount') {
    discountAmount = promoCode.discount_value;
  }

  // Apply maximum discount limit if set
  if (promoCode.max_discount_amount && discountAmount > promoCode.max_discount_amount) {
    discountAmount = promoCode.max_discount_amount;
  }

  return Number(discountAmount.toFixed(2));
};