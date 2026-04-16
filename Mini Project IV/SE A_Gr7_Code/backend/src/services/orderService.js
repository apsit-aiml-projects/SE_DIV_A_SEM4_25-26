import { ApiError } from "../utils/apiError.js";
import { query } from "../config/db.js";

const transitions = {
  pending: ["preparing"],
  preparing: ["ready"],
  ready: [],
  served: []
};

export const canTransitionKitchenStatus = (currentStatus, nextStatus) =>
  transitions[currentStatus]?.includes(nextStatus) || false;

export const canTransitionManagerStatus = (currentStatus, nextStatus) =>
  currentStatus === "ready" && nextStatus === "served";

export const buildOrderItems = (menuRows, items) => {
  const menuMap = new Map(menuRows.map((row) => [row.id, row]));
  const detailedItems = items.map((item) => {
    const menuItem = menuMap.get(item.menuItemId);
    if (!menuItem) {
      throw new ApiError(400, `Menu item ${item.menuItemId} not found`);
    }

    const quantity = Number(item.quantity || 1);
    if (Number.isNaN(quantity) || quantity < 1) {
      throw new ApiError(400, `Invalid quantity for menu item ${item.menuItemId}`);
    }

    return {
      menuItemId: menuItem.id,
      name: menuItem.name,
      price: Number(menuItem.price),
      quantity,
      subtotal: Number(menuItem.price) * quantity,
      customizations: item.customizations || []
    };
  });

  const totalPrice = detailedItems.reduce((sum, item) => sum + item.subtotal, 0);
  const subtotal = Number(totalPrice.toFixed(2));
  return { detailedItems, subtotal, totalPrice: subtotal };
};

// New functions for enhanced features

export const calculateOrderTotal = async (subtotal) => {
  // Get billing settings (with graceful defaults if table doesn't exist)
  let gstRate = 0;
  let serviceChargeRate = 0;

  try {
    const [gstSetting] = await query("SELECT setting_value FROM billing_settings WHERE setting_key = 'gst_rate'");
    const [serviceChargeSetting] = await query("SELECT setting_value FROM billing_settings WHERE setting_key = 'service_charge_rate'");
    const [enableGST] = await query("SELECT setting_value FROM billing_settings WHERE setting_key = 'enable_gst'");
    const [enableServiceCharge] = await query("SELECT setting_value FROM billing_settings WHERE setting_key = 'enable_service_charge'");

    gstRate = enableGST?.setting_value === 'true' ? parseFloat(gstSetting?.setting_value || '0.18') : 0;
    serviceChargeRate = enableServiceCharge?.setting_value === 'true' ? parseFloat(serviceChargeSetting?.setting_value || '0.10') : 0;
  } catch (err) {
    // billing_settings table might not exist yet, use defaults
    console.warn("billing_settings table not found, using default tax rates");
    gstRate = 0.18; // Default 18% GST
    serviceChargeRate = 0.10; // Default 10% service charge
  }

  const taxAmount = subtotal * gstRate;
  const serviceCharge = subtotal * serviceChargeRate;
  const finalTotal = subtotal + taxAmount + serviceCharge;

  return {
    taxAmount: Number(taxAmount.toFixed(2)),
    serviceCharge: Number(serviceCharge.toFixed(2)),
    finalTotal: Number(finalTotal.toFixed(2))
  };
};

export const validatePromoCode = async (code, orderAmount) => {
  try {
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
  } catch (err) {
    // promo_codes table might not exist yet
    console.warn("promo_codes table not found, promo codes unavailable");
    return null;
  }
};

export const applyDiscount = (promoCode, orderAmount) => {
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

export const updateOrderTiming = async (orderId, eventType) => {
  try {
    const timeFields = {
      'kitchen_received': 'kitchen_received_at',
      'preparation_started': 'preparation_started_at',
      'ready': 'ready_at',
      'served': 'served_at',
      'delivered': 'delivered_at'
    };

    const field = timeFields[eventType];
    if (!field) return;

    await query(
      `UPDATE order_timings SET ${field} = datetime('now') WHERE order_id = ?`,
      [orderId]
    );

    // Calculate actual prep time when order is ready
    if (eventType === 'ready') {
      await query(
        `UPDATE order_timings
         SET actual_prep_time = ROUND((julianday(ready_at) - julianday(preparation_started_at)) * 1440)
         WHERE order_id = ? AND preparation_started_at IS NOT NULL`,
        [orderId]
      );
    }
  } catch (err) {
    // order_timings table might not exist yet
    console.warn("order_timings update failed (table may not exist)");
  }
};
