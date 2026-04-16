import { query } from "../config/db.js";
import { emitRoleEvent, emitUserEvent } from "../config/socket.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import {
  buildOrderItems,
  canTransitionKitchenStatus,
  canTransitionManagerStatus,
  calculateOrderTotal,
  validatePromoCode,
  applyDiscount,
  updateOrderTiming
} from "../services/orderService.js";
import { ensureTableInfrastructure } from "../utils/tableManagement.js";

const parseItems = (value) => {
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
};

const syncLowStockAlertForIngredient = async (ingredientId, currentStock, minStockLevel) => {
  const [existingAlert] = await query(
    `SELECT id
     FROM low_stock_alerts
     WHERE ingredient_id = ? AND status = 'active'`,
    [ingredientId]
  );

  if (currentStock <= minStockLevel && !existingAlert) {
    await query(
      `INSERT INTO low_stock_alerts (ingredient_id, current_stock, min_stock_level, status)
       VALUES (?, ?, ?, 'active')`,
      [ingredientId, currentStock, minStockLevel]
    );
  }

  if (currentStock > minStockLevel && existingAlert) {
    await query(
      `UPDATE low_stock_alerts
       SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP
       WHERE ingredient_id = ? AND status = 'active'`,
      [ingredientId]
    );
  }
};

const applyInventoryUsageForOrder = async (orderId, detailedItems, adjustedBy) => {
  if (!Array.isArray(detailedItems) || detailedItems.length === 0) return;

  const recipeRows = await query(
    `SELECT
       ri.menu_item_id AS menuItemId,
       ri.ingredient_id AS ingredientId,
       ri.quantity_required AS quantityRequired,
       i.current_stock AS currentStock,
       i.min_stock_level AS minStockLevel
     FROM recipe_ingredients ri
     JOIN ingredients i ON i.id = ri.ingredient_id
     WHERE ri.menu_item_id IN (${detailedItems.map(() => "?").join(",")})`,
    detailedItems.map((item) => item.menuItemId)
  );

  if (!recipeRows.length) return;

  const usageByIngredient = new Map();

  recipeRows.forEach((row) => {
    const orderedItem = detailedItems.find((item) => Number(item.menuItemId) === Number(row.menuItemId));
    if (!orderedItem) return;

    const previous = usageByIngredient.get(row.ingredientId) || {
      ingredientId: row.ingredientId,
      quantityChange: 0,
      currentStock: Number(row.currentStock || 0),
      minStockLevel: Number(row.minStockLevel || 0)
    };

    previous.quantityChange += Number(row.quantityRequired || 0) * Number(orderedItem.quantity || 0);
    usageByIngredient.set(row.ingredientId, previous);
  });

  for (const usage of usageByIngredient.values()) {
    if (!usage.quantityChange) continue;

    const newStock = usage.currentStock - usage.quantityChange;
    if (newStock < 0) continue;

    await query(
      `INSERT INTO stock_adjustments (
         ingredient_id, adjustment_type, quantity_change,
         previous_stock, new_stock, reason, adjusted_by
       ) VALUES (?, 'usage', ?, ?, ?, ?, ?)`,
      [
        usage.ingredientId,
        -usage.quantityChange,
        usage.currentStock,
        newStock,
        `Auto deduction for order #${orderId}`,
        adjustedBy
      ]
    );

    await query(
      `UPDATE ingredients
       SET current_stock = ?
       WHERE id = ?`,
      [newStock, usage.ingredientId]
    );

    await syncLowStockAlertForIngredient(usage.ingredientId, newStock, usage.minStockLevel);
  }
};

const releaseTableIfCustomerIsSettled = async (customerId) => {
  await ensureTableInfrastructure();

  const [openOrder] = await query(
    `SELECT id
     FROM orders
     WHERE customer_id = ?
       AND payment_status = 'unpaid'
       AND status IN ('pending', 'preparing', 'ready', 'served')
     LIMIT 1`,
    [customerId]
  );

  if (!openOrder) {
    // Get customer's current table
    const [customer] = await query(
      "SELECT table_number FROM users WHERE id = ?",
      [customerId]
    );

    // If customer has a table assigned, mark it as dirty
    if (customer?.table_number) {
      await query(
        `UPDATE tables 
         SET status = 'dirty', current_customer_id = NULL 
         WHERE table_number = ?`,
        [customer.table_number]
      );

      // Log the status change
      const [table] = await query("SELECT id FROM tables WHERE table_number = ?", [customer.table_number]);
      if (table) {
        await query(
          `INSERT INTO table_status_history (table_id, previous_status, new_status, changed_by) 
           VALUES (?, ?, ?, ?)`,
          [table.id, 'occupied', 'dirty', customerId]
        );
      }

      // Emit socket event for real-time update
      emitRoleEvent("manager", "table:freed", {
        tableNumber: customer.table_number,
        status: "dirty",
        message: "Customer has left. Table needs cleaning."
      });
    }

    // Clear customer's table assignment
    await query("UPDATE users SET table_number = NULL WHERE id = ?", [customerId]);
  }
};

export const createOrder = asyncHandler(async (req, res) => {
  console.log("📋 createOrder called with body:", JSON.stringify(req.body));
  console.log("👤 User ID:", req.user?.id);
  
  const { items, specialInstructions, discountCode, orderType = 'dine_in', deliveryAddress, deliveryPhone, deliveryInstructions } = req.body;

  if (!Array.isArray(items) || !items.length) {
    console.error("❌ Invalid items array");
    throw new ApiError(400, "Order items are required");
  }

  console.log("✅ Items validated, count:", items.length);

  // Validate table assignment for dine-in orders
  if (orderType === 'dine_in') {
    const [customer] = await query("SELECT table_number AS tableNumber FROM users WHERE id = ?", [req.user.id]);
    if (!customer?.tableNumber) {
      console.error("❌ No table assigned");
      throw new ApiError(400, "Please select your table number before placing an order");
    }
    console.log("✅ Table assigned:", customer.tableNumber);
  }

  // Validate delivery details for delivery orders
  if (orderType === 'delivery') {
    if (!deliveryAddress || !deliveryPhone) {
      throw new ApiError(400, "Delivery address and phone number are required for delivery orders");
    }
  }

  const itemIds = [...new Set(items.map((item) => Number(item.menuItemId)).filter(Boolean))];
  if (!itemIds.length) {
    console.error("❌ No valid menu item IDs");
    throw new ApiError(400, "Invalid order items");
  }

  console.log("✅ Item IDs extracted:", itemIds);

  // Get menu items; if prep_time_minutes column doesn't exist yet, fall back to defaults
  const tableInfo = await query("PRAGMA table_info(menu_items)");
  const hasPrepTime = tableInfo.some((col) => col.name === "prep_time_minutes");
  console.log("🧩 menu_items columns:", tableInfo.map((c) => c.name));
  console.log("🧩 hasPrepTime?", hasPrepTime);

  const placeholders = itemIds.map(() => "?").join(",");
  const selectCols = hasPrepTime
    ? "id, name, price, COALESCE(prep_time_minutes, 15) as prep_time_minutes"
    : "id, name, price";

  const menuRows = await query(
    `SELECT ${selectCols} FROM menu_items WHERE id IN (${placeholders}) AND is_available = 1`,
    itemIds
  );

  if (menuRows.length !== itemIds.length) {
    console.error("❌ Menu items mismatch. Expected:", itemIds.length, "Found:", menuRows.length);
    throw new ApiError(400, "Some menu items are not available");
  }

  console.log("✅ Menu items found:", menuRows.length);

  const { detailedItems, subtotal } = buildOrderItems(menuRows, items);

  // Calculate estimated prep time (max of all items)
  const estimatedPrepTime = Math.max(...detailedItems.map(item => menuRows.find(m => m.id === item.menuItemId)?.prep_time_minutes || 15));

  console.log("✅ Order items built. Subtotal:", subtotal, "Prep time:", estimatedPrepTime);

  // Validate and apply discount if provided
  let discountAmount = 0;
  if (discountCode) {
    console.log("🏷️  Validating promo code:", discountCode);
    const promoCode = await validatePromoCode(discountCode, subtotal);
    if (!promoCode) {
      console.error("❌ Invalid promo code");
      throw new ApiError(400, "Invalid or expired promo code");
    }
    discountAmount = applyDiscount(promoCode, subtotal);
    console.log("✅ Discount applied:", discountAmount);
  }

  // Calculate final total with tax and service charges
  console.log("💰 Calculating total with tax...");
  const { taxAmount, serviceCharge, finalTotal } = await calculateOrderTotal(subtotal - discountAmount);
  console.log("✅ Final total calculated:", finalTotal, "(tax:", taxAmount, "service:", serviceCharge, ")");

  // Create order with enhanced fields (using existing columns only for now)
  console.log("💾 Inserting order into database...");
  const result = await query(
    `INSERT INTO orders (
      customer_id, items, total_price, status, payment_status
    ) VALUES (?, ?, ?, 'pending', 'unpaid')`,
    [req.user.id, JSON.stringify(detailedItems), finalTotal]
  );
  console.log("✅ Order created with ID:", result.insertId);

  // Insert order items into normalized table (if table exists)
  // Will be skipped if table doesn't exist yet
  try {
    for (const item of detailedItems) {
      await query(
        `INSERT INTO order_items (order_id, menu_item_id, name, price, quantity, subtotal, customizations)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [result.insertId, item.menuItemId, item.name, item.price, item.quantity, item.subtotal, JSON.stringify(item.customizations || [])]
      );
    }
  } catch (err) {
    // order_items table might not exist yet, skip silently
    console.warn("order_items insertion skipped (table may not exist)");
  }

  // Create order timing record (if table exists)
  try {
    await query(
      `INSERT INTO order_timings (order_id, order_placed_at, estimated_prep_time)
       VALUES (?, datetime('now'), ?)`,
      [result.insertId, estimatedPrepTime]
    );
  } catch (err) {
    // order_timings table might not exist yet, skip silently
    console.warn("order_timings insertion skipped (table may not exist)");
  }

  try {
    await applyInventoryUsageForOrder(result.insertId, detailedItems, req.user.id);
  } catch (err) {
    console.warn("inventory auto-deduction skipped", err?.message);
  }

  // Get complete order details
  const [created] = await query(
    `SELECT o.id, o.customer_id AS customerId, o.total_price AS totalPrice,
            o.status, o.payment_status AS paymentStatus,
            o.created_at AS createdAt,
            u.name AS customerName, u.table_number AS tableNumber
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     WHERE o.id = ?`,
    [result.insertId]
  );

  // Get order items (if table exists, otherwise use items from stored JSON)
  let orderItems = detailedItems;
  try {
    const items = await query(
      `SELECT id, menu_item_id AS menuItemId, name, price, quantity, subtotal, customizations
       FROM order_items WHERE order_id = ?`,
      [result.insertId]
    );
    if (items.length > 0) {
      orderItems = items.map(item => ({ ...item, customizations: JSON.parse(item.customizations || '[]') }));
    }
  } catch (err) {
    // order_items table might not exist, use original detailedItems
    console.warn("order_items retrieval failed, using original items");
  }

  const payload = {
    ...created,
    items: orderItems
  };

  // Emit socket events
  emitRoleEvent("kitchen", "order:created", payload);
  emitRoleEvent("manager", "order:created", payload);
  emitUserEvent(req.user.id, "order:created", payload);

  // Create notification for customer (if table exists)
  try {
    await query(
      `INSERT INTO notifications (user_id, type, title, message, data, sent_via)
       VALUES (?, 'order_status', 'Order Placed', 'Your order has been placed successfully', ?, 'app')`,
      [req.user.id, JSON.stringify({ orderId: result.insertId, estimatedTime: estimatedPrepTime })]
    );
  } catch (err) {
    // notifications table might not exist yet, skip silently
    console.warn("notifications insertion skipped (table may not exist)");
  }

  console.log("✨ Order placed successfully. Responding with payload:", JSON.stringify(payload));
  res.status(201).json(payload);
});

export const getCustomerOrders = asyncHandler(async (req, res) => {
  // Only select columns that exist in the original schema
  const orders = await query(
    `SELECT o.id, o.customer_id AS customerId, o.total_price AS totalPrice,
            o.status, o.payment_status AS paymentStatus,
            o.created_at AS createdAt, o.items
     FROM orders o WHERE o.customer_id = ? ORDER BY o.created_at DESC`,
    [req.user.id]
  );

  // Parse items from JSON and return
  const ordersWithItems = orders.map(order => ({
    ...order,
    items: order.items ? JSON.parse(order.items) : []
  }));

  res.json(ordersWithItems);
});

export const getKitchenOrders = asyncHandler(async (_req, res) => {
  const orders = await query(
    `SELECT o.id, o.customer_id AS customerId, o.total_price AS totalPrice,
            o.status, o.created_at AS createdAt, o.items,
            u.name AS customerName, u.table_number AS tableNumber
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     WHERE o.status IN ('pending', 'preparing', 'ready')
     ORDER BY o.created_at ASC`
  );

  // Parse items from JSON
  const ordersWithItems = orders.map(order => ({
    ...order,
    items: order.items ? JSON.parse(order.items) : []
  }));

  res.json(ordersWithItems);
});

export const updateKitchenOrderStatus = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { status } = req.body;

  const [order] = await query("SELECT id, customer_id AS customerId, status FROM orders WHERE id = ?", [orderId]);
  if (!order) {
    throw new ApiError(404, "Order not found");
  }

  if (!canTransitionKitchenStatus(order.status, status)) {
    throw new ApiError(400, `Invalid transition from ${order.status} to ${status}`);
  }

  await query("UPDATE orders SET status = ? WHERE id = ?", [status, orderId]);

  // Update timing based on status change (if table exists)
  if (status === 'preparing') {
    try {
      await updateOrderTiming(orderId, 'preparation_started');
    } catch (err) {
      console.warn("order_timings update failed");
    }
  } else if (status === 'ready') {
    try {
      await updateOrderTiming(orderId, 'ready');
    } catch (err) {
      console.warn("order_timings update failed");
    }
  }

  // Get updated order with items
  const [updated] = await query(
    `SELECT o.id, o.customer_id AS customerId, o.total_price AS totalPrice,
            o.status, o.payment_status AS paymentStatus,
            o.created_at AS createdAt, u.name AS customerName, u.table_number AS tableNumber
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     WHERE o.id = ?`,
    [orderId]
  );

  // Get order items
  let orderItems = [];
  try {
    orderItems = await query(
      `SELECT id, menu_item_id AS menuItemId, name, price, quantity, subtotal
       FROM order_items WHERE order_id = ?`,
      [orderId]
    );
  } catch {
    // order_items table doesn't exist
  }

  const payload = {
    ...updated,
    items: orderItems
  };

  // Emit socket events
  emitRoleEvent("kitchen", "order:updated", payload);
  emitRoleEvent("manager", "order:updated", payload);
  emitUserEvent(order.customerId, "order:updated", payload);

  // Create notification for customer (if table exists)
  const notificationMessage = status === 'preparing' ? 'Your order is being prepared' :
                             status === 'ready' ? 'Your order is ready for pickup!' : 'Order status updated';

  try {
    await query(
      `INSERT INTO notifications (user_id, type, title, message, data, sent_via)
       VALUES (?, 'order_status', 'Order Update', ?, ?, 'app')`,
      [order.customerId, notificationMessage, JSON.stringify({ orderId, status })]
    );
  } catch (err) {
    console.warn("notifications insertion failed");
  }

  res.json(payload);
});

export const getManagerOrders = asyncHandler(async (_req, res) => {
  const rows = await query(
    `SELECT o.id, o.customer_id AS customerId, o.items, o.total_price AS totalPrice,
            o.status, o.payment_status AS paymentStatus, o.created_at AS createdAt,
            u.name AS customerName, u.table_number AS tableNumber
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     ORDER BY o.created_at DESC`
  );

  res.json(rows.map((row) => ({ ...row, items: parseItems(row.items) })));
});

export const markServed = asyncHandler(async (req, res) => {
  const { orderId } = req.params;

  const [order] = await query("SELECT id, customer_id AS customerId, status FROM orders WHERE id = ?", [orderId]);
  if (!order) {
    throw new ApiError(404, "Order not found");
  }

  if (!canTransitionManagerStatus(order.status, "served")) {
    throw new ApiError(400, "Only ready orders can be marked served");
  }

  await query("UPDATE orders SET status = 'served' WHERE id = ?", [orderId]);

  const [updated] = await query(
    `SELECT o.id, o.customer_id AS customerId, o.items, o.total_price AS totalPrice,
            o.status, o.payment_status AS paymentStatus, o.created_at AS createdAt,
            u.name AS customerName, u.table_number AS tableNumber
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     WHERE o.id = ?`,
    [orderId]
  );

  const payload = { ...updated, items: parseItems(updated.items) };
  emitRoleEvent("manager", "order:updated", payload);
  emitUserEvent(order.customerId, "order:updated", payload);

  res.json(payload);
});

export const updatePaymentStatus = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { paymentStatus } = req.body;

  if (!["unpaid", "paid"].includes(paymentStatus)) {
    throw new ApiError(400, "paymentStatus must be unpaid or paid");
  }

  const [order] = await query(
    "SELECT id, customer_id AS customerId, total_price AS totalPrice, payment_status AS paymentStatus FROM orders WHERE id = ?",
    [orderId]
  );

  if (!order) {
    throw new ApiError(404, "Order not found");
  }

  await query("UPDATE orders SET payment_status = ? WHERE id = ?", [paymentStatus, orderId]);

  if (paymentStatus === "paid") {
    await query(
      `INSERT INTO payments (order_id, amount, payment_method, status)
       VALUES (?, ?, 'cash', 'paid')
       ON CONFLICT(order_id) DO UPDATE SET amount = excluded.amount, status = excluded.status, paid_at = CURRENT_TIMESTAMP`,
      [orderId, order.totalPrice]
    );
    await releaseTableIfCustomerIsSettled(order.customerId);
  }

  const [updated] = await query(
    `SELECT o.id, o.customer_id AS customerId, o.items, o.total_price AS totalPrice,
            o.status, o.payment_status AS paymentStatus, o.created_at AS createdAt,
            u.name AS customerName, u.table_number AS tableNumber
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     WHERE o.id = ?`,
    [orderId]
  );

  const payload = { ...updated, items: parseItems(updated.items) };
  emitRoleEvent("manager", "order:updated", payload);
  emitUserEvent(order.customerId, "order:updated", payload);

  res.json(payload);
});

export const getPayments = asyncHandler(async (_req, res) => {
  const rows = await query(
    `SELECT p.id, p.order_id AS orderId, p.amount, p.payment_method AS paymentMethod,
            p.status, p.paid_at AS paidAt, u.name AS customerName
     FROM payments p
     JOIN orders o ON o.id = p.order_id
     JOIN users u ON u.id = o.customer_id
     ORDER BY p.paid_at DESC`
  );

  res.json(rows);
});

export const payOrderByCustomer = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const paymentMethod = ["upi", "card", "cash"].includes(req.body?.paymentMethod)
    ? req.body.paymentMethod
    : "upi";

  const [order] = await query(
    `SELECT id, customer_id AS customerId, total_price AS totalPrice, status, payment_status AS paymentStatus
     FROM orders
     WHERE id = ?`,
    [orderId]
  );

  if (!order) {
    throw new ApiError(404, "Order not found");
  }

  if (order.customerId !== req.user.id) {
    throw new ApiError(403, "You can only pay your own orders");
  }

  if (order.status !== "served") {
    throw new ApiError(400, "Bill can be paid after order is served");
  }

  if (order.paymentStatus === "paid") {
    throw new ApiError(400, "Order is already paid");
  }

  await query("UPDATE orders SET payment_status = 'paid' WHERE id = ?", [orderId]);
  await query(
    `INSERT INTO payments (order_id, amount, payment_method, status)
     VALUES (?, ?, ?, 'paid')
     ON CONFLICT(order_id) DO UPDATE SET amount = excluded.amount, payment_method = excluded.payment_method, status = excluded.status, paid_at = CURRENT_TIMESTAMP`,
    [orderId, order.totalPrice, paymentMethod]
  );
  await releaseTableIfCustomerIsSettled(order.customerId);

  const [updatedOrder] = await query(
    `SELECT o.id, o.customer_id AS customerId, o.items, o.total_price AS totalPrice,
            o.status, o.payment_status AS paymentStatus, o.created_at AS createdAt,
            u.name AS customerName, u.table_number AS tableNumber
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     WHERE o.id = ?`,
    [orderId]
  );

  const [payment] = await query(
    `SELECT id, order_id AS orderId, amount, payment_method AS paymentMethod, status, paid_at AS paidAt
     FROM payments
     WHERE order_id = ?`,
    [orderId]
  );

  const payload = {
    ...updatedOrder,
    items: parseItems(updatedOrder.items),
    receipt: {
      receiptNo: payment?.id,
      orderId: payment?.orderId ?? Number(orderId),
      amount: payment?.amount ?? order.totalPrice,
      paymentMethod: payment?.paymentMethod ?? paymentMethod,
      paymentStatus: payment?.status ?? "paid",
      paidAt: payment?.paidAt ?? new Date().toISOString()
    }
  };
  emitRoleEvent("manager", "payment:paid", payload);
  emitRoleEvent("manager", "order:updated", payload);
  emitUserEvent(req.user.id, "order:updated", payload);

  res.json(payload);
});

export const createWaiterCall = asyncHandler(async (req, res) => {
  const { message } = req.body;
  const [customer] = await query(
    "SELECT id, name, table_number AS tableNumber FROM users WHERE id = ?",
    [req.user.id]
  );

  if (!customer) {
    throw new ApiError(404, "Customer not found");
  }
  if (!customer.tableNumber) {
    throw new ApiError(400, "Please select your table number first");
  }

  const result = await query(
    `INSERT INTO waiter_calls (customer_id, table_number, message, status)
     VALUES (?, ?, ?, 'open')`,
    [req.user.id, customer.tableNumber, message || "Need assistance at table"]
  );

  const [created] = await query(
    `SELECT wc.id, wc.customer_id AS customerId, wc.table_number AS tableNumber, wc.message,
            wc.status, wc.created_at AS createdAt, wc.resolved_at AS resolvedAt, u.name AS customerName
     FROM waiter_calls wc
     JOIN users u ON u.id = wc.customer_id
     WHERE wc.id = ?`,
    [result.insertId]
  );

  emitRoleEvent("manager", "waiter:called", created);
  emitUserEvent(req.user.id, "waiter:called", created);
  res.status(201).json(created);
});

export const getWaiterCalls = asyncHandler(async (_req, res) => {
  const rows = await query(
    `SELECT wc.id, wc.customer_id AS customerId, wc.table_number AS tableNumber, wc.message,
            wc.status, wc.created_at AS createdAt, wc.resolved_at AS resolvedAt, u.name AS customerName
     FROM waiter_calls wc
     JOIN users u ON u.id = wc.customer_id
     ORDER BY wc.created_at DESC`
  );

  res.json(rows);
});

export const resolveWaiterCall = asyncHandler(async (req, res) => {
  const { callId } = req.params;
  const [call] = await query("SELECT id, customer_id AS customerId FROM waiter_calls WHERE id = ?", [
    callId
  ]);

  if (!call) {
    throw new ApiError(404, "Waiter call not found");
  }

  await query(
    "UPDATE waiter_calls SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP WHERE id = ?",
    [callId]
  );

  const [updated] = await query(
    `SELECT wc.id, wc.customer_id AS customerId, wc.table_number AS tableNumber, wc.message,
            wc.status, wc.created_at AS createdAt, wc.resolved_at AS resolvedAt, u.name AS customerName
     FROM waiter_calls wc
     JOIN users u ON u.id = wc.customer_id
     WHERE wc.id = ?`,
    [callId]
  );

  emitRoleEvent("manager", "waiter:updated", updated);
  emitUserEvent(call.customerId, "waiter:updated", updated);
  res.json(updated);
});

// Manager marks table as cleaned (dirty -> empty)
export const markTableCleaned = asyncHandler(async (req, res) => {
  const { tableNumber } = req.params;
  await ensureTableInfrastructure();

  const [table] = await query("SELECT id, status FROM tables WHERE table_number = ?", [
    tableNumber
  ]);

  if (!table) {
    throw new ApiError(404, "Table not found");
  }

  if (table.status !== "dirty") {
    throw new ApiError(400, "Only dirty tables can be marked as cleaned");
  }

  // Update table status to empty
  await query("UPDATE tables SET status = 'empty' WHERE table_number = ?", [tableNumber]);

  // Log the status change
  await query(
    `INSERT INTO table_status_history (table_id, previous_status, new_status, changed_by) 
     VALUES (?, ?, ?, ?)`,
    [table.id, "dirty", "empty", req.user.id]
  );

  // Get updated table
  const [updated] = await query("SELECT id, table_number, status, capacity, section FROM tables WHERE table_number = ?", [
    tableNumber
  ]);

  // Emit socket event for real-time update
  emitRoleEvent("manager", "table:cleaned", {
    tableNumber: updated.table_number,
    status: "empty",
    message: "Table cleaned and ready for new customers"
  });

  res.json({
    success: true,
    data: updated,
    message: `Table ${tableNumber} marked as cleaned`
  });
});

export const assignWaiterToTable = asyncHandler(async (req, res) => {
  const { tableNumber } = req.params;
  const { staffId } = req.body;

  await ensureTableInfrastructure();

  const [table] = await query(
    `SELECT id, table_number AS tableNumber
     FROM tables
     WHERE table_number = ?`,
    [tableNumber]
  );

  if (!table) {
    throw new ApiError(404, "Table not found");
  }

  const [existingAssignment] = await query(
    `SELECT
       t.current_customer_id AS currentCustomerId,
       waiter_staff.user_id AS assignedWaiterUserId
     FROM tables t
     LEFT JOIN staff waiter_staff ON waiter_staff.id = t.assigned_waiter_staff_id
     WHERE t.table_number = ?`,
    [tableNumber]
  );

  if (staffId === null || staffId === undefined || staffId === "") {
    await query(
      `UPDATE tables
       SET assigned_waiter_staff_id = NULL
       WHERE table_number = ?`,
      [tableNumber]
    );

    const [updatedWithoutWaiter] = await query(
      `SELECT
         t.table_number AS tableNumber,
         t.assigned_waiter_staff_id AS assignedWaiterStaffId
       FROM tables t
       WHERE t.table_number = ?`,
      [tableNumber]
    );

    emitRoleEvent("manager", "table:updated", {
      tableNumber: updatedWithoutWaiter.tableNumber,
      assignedWaiterStaffId: null,
      assignedWaiterName: null
    });
    if (existingAssignment?.currentCustomerId) {
      emitUserEvent(existingAssignment.currentCustomerId, "table:updated", {
        tableNumber: updatedWithoutWaiter.tableNumber,
        assignedWaiterStaffId: null,
        assignedWaiterName: null
      });
    }
    if (existingAssignment?.assignedWaiterUserId) {
      emitUserEvent(existingAssignment.assignedWaiterUserId, "table:updated", {
        tableNumber: updatedWithoutWaiter.tableNumber,
        assignedWaiterStaffId: null,
        assignedWaiterName: null
      });
    }

    return res.json({
      success: true,
      message: `Waiter unassigned from table ${tableNumber}`,
      data: {
        tableNumber: updatedWithoutWaiter.tableNumber,
        assignedWaiterStaffId: null,
        assignedWaiterName: null
      }
    });
  }

  const [staffMember] = await query(
    `SELECT
       s.id,
       s.user_id AS userId,
       s.position,
       s.department,
       s.status,
       u.name AS userName
     FROM staff s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = ?`,
    [staffId]
  );

  if (!staffMember) {
    throw new ApiError(404, "Staff member not found");
  }

  if (staffMember.status !== "active") {
    throw new ApiError(400, "Only active staff can be assigned to tables");
  }

  await query(
    `UPDATE tables
     SET assigned_waiter_staff_id = ?
     WHERE table_number = ?`,
    [staffId, tableNumber]
  );

  const [updated] = await query(
    `SELECT
       t.table_number AS tableNumber,
       t.assigned_waiter_staff_id AS assignedWaiterStaffId,
       u.name AS assignedWaiterName,
       t.current_customer_id AS currentCustomerId
     FROM tables t
     LEFT JOIN staff s ON s.id = t.assigned_waiter_staff_id
     LEFT JOIN users u ON u.id = s.user_id
     WHERE t.table_number = ?`,
    [tableNumber]
  );

  emitRoleEvent("manager", "table:updated", updated);
  if (updated?.currentCustomerId) {
    emitUserEvent(updated.currentCustomerId, "table:updated", updated);
  }
  if (existingAssignment?.assignedWaiterUserId && Number(existingAssignment.assignedWaiterUserId) !== Number(staffMember.userId)) {
    emitUserEvent(existingAssignment.assignedWaiterUserId, "table:updated", updated);
  }
  emitUserEvent(staffMember.userId, "table:updated", updated);

  res.json({
    success: true,
    message: `${staffMember.userName} assigned to table ${tableNumber}`,
    data: updated
  });
});
