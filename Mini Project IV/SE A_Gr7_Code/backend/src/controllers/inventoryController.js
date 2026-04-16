import { query } from "../config/db.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";

// GET all ingredients with low stock warning
export const getInventory = asyncHandler(async (req, res) => {
  const ingredients = await query(`
    SELECT 
      i.id,
      i.name,
      i.category,
      i.unit,
      i.current_stock,
      i.min_stock_level,
      i.reorder_quantity,
      i.cost_per_unit,
      i.supplier_id,
      i.last_restocked,
      s.name as supplier_name,
      CASE WHEN i.current_stock <= i.min_stock_level THEN 'LOW' ELSE 'OK' END as stock_status,
      (i.current_stock * i.cost_per_unit) as total_value
    FROM ingredients i
    LEFT JOIN suppliers s ON i.supplier_id = s.id
    ORDER BY i.category, i.name
  `);

  res.json(ingredients);
});

// GET low stock alerts
export const getLowStockAlerts = asyncHandler(async (req, res) => {
  const alerts = await query(`
    SELECT 
      lsa.id,
      lsa.ingredient_id,
      lsa.current_stock,
      lsa.min_stock_level,
      lsa.status,
      lsa.created_at,
      i.name as ingredient_name,
      i.unit,
      i.reorder_quantity,
      s.name as supplier_name,
      s.phone as supplier_phone
    FROM low_stock_alerts lsa
    JOIN ingredients i ON lsa.ingredient_id = i.id
    LEFT JOIN suppliers s ON i.supplier_id = s.id
    WHERE lsa.status = 'active'
    ORDER BY lsa.created_at DESC
  `);

  res.json(alerts);
});

// GET ingredient by ID
export const getIngredientById = asyncHandler(async (req, res) => {
  const { ingredientId } = req.params;

  const [ingredient] = await query(`
    SELECT 
      i.*,
      s.name as supplier_name,
      s.email as supplier_email,
      s.phone as supplier_phone
    FROM ingredients i
    LEFT JOIN suppliers s ON i.supplier_id = s.id
    WHERE i.id = ?
  `, [ingredientId]);

  if (!ingredient) {
    throw new ApiError(404, 'Ingredient not found');
  }

  // Get recent stock adjustments
  const adjustments = await query(`
    SELECT 
      sa.*,
      u.name as adjusted_by_name
    FROM stock_adjustments sa
    JOIN users u ON sa.adjusted_by = u.id
    WHERE sa.ingredient_id = ?
    ORDER BY sa.created_at DESC
    LIMIT 10
  `, [ingredientId]);

  ingredient.recent_adjustments = adjustments;
  res.json(ingredient);
});

// ADD ingredient
export const addIngredient = asyncHandler(async (req, res) => {
  const {
    name,
    category,
    unit,
    current_stock,
    min_stock_level,
    reorder_quantity,
    cost_per_unit,
    supplier_id
  } = req.body;

  if (!name || !category || !unit || current_stock === undefined || 
      !min_stock_level || !reorder_quantity || !cost_per_unit) {
    throw new ApiError(400, 'Missing required fields');
  }

  try {
    const result = await query(`
      INSERT INTO ingredients (
        name, category, unit, current_stock, min_stock_level, 
        reorder_quantity, cost_per_unit, supplier_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [name, category, unit, current_stock, min_stock_level,
        reorder_quantity, cost_per_unit, supplier_id || null]);

    const [newIngredient] = await query('SELECT * FROM ingredients WHERE id = ?', [result.insertId]);
    res.status(201).json(newIngredient);
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      throw new ApiError(409, 'Ingredient already exists');
    }
    throw error;
  }
});

// UPDATE ingredient
export const updateIngredient = asyncHandler(async (req, res) => {
  const { ingredientId } = req.params;
  const { name, category, unit, min_stock_level, reorder_quantity, cost_per_unit, supplier_id } = req.body;

  const [ingredient] = await query('SELECT * FROM ingredients WHERE id = ?', [ingredientId]);
  if (!ingredient) {
    throw new ApiError(404, 'Ingredient not found');
  }

  try {
    await query(`
      UPDATE ingredients 
      SET name = COALESCE(?, name),
          category = COALESCE(?, category),
          unit = COALESCE(?, unit),
          min_stock_level = COALESCE(?, min_stock_level),
          reorder_quantity = COALESCE(?, reorder_quantity),
          cost_per_unit = COALESCE(?, cost_per_unit),
          supplier_id = ?
      WHERE id = ?
    `, [name, category, unit, min_stock_level, reorder_quantity, cost_per_unit, supplier_id, ingredientId]);

    const [updated] = await query('SELECT * FROM ingredients WHERE id = ?', [ingredientId]);
    res.json(updated);
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      throw new ApiError(409, 'Ingredient name already exists');
    }
    throw error;
  }
});

// ADJUST stock (purchase, usage, wastage, correction)
export const adjustStock = asyncHandler(async (req, res) => {
  const { ingredientId } = req.params;
  const { adjustment_type, quantity_change, reason } = req.body;

  if (!adjustment_type || quantity_change === undefined) {
    throw new ApiError(400, 'Missing required fields');
  }

  if (!['purchase', 'usage', 'wastage', 'correction'].includes(adjustment_type)) {
    throw new ApiError(400, 'Invalid adjustment type');
  }

  const [ingredient] = await query('SELECT * FROM ingredients WHERE id = ?', [ingredientId]);
  if (!ingredient) {
    throw new ApiError(404, 'Ingredient not found');
  }

  const new_stock = ingredient.current_stock + quantity_change;
  if (new_stock < 0) {
    throw new ApiError(400, 'Stock cannot be negative');
  }

  try {
    await query(`
      INSERT INTO stock_adjustments (
        ingredient_id, adjustment_type, quantity_change, 
        previous_stock, new_stock, reason, adjusted_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [ingredientId, adjustment_type, quantity_change,
        ingredient.current_stock, new_stock, reason || null, req.user.id]);

    await query('UPDATE ingredients SET current_stock = ? WHERE id = ?', [new_stock, ingredientId]);

    // Check if stock is now below minimum level and create alert if needed
    const [existingAlert] = await query(
      'SELECT id FROM low_stock_alerts WHERE ingredient_id = ? AND status = "active"',
      [ingredientId]
    );

    if (new_stock <= ingredient.min_stock_level && !existingAlert) {
      await query(`
        INSERT INTO low_stock_alerts (ingredient_id, current_stock, min_stock_level, status)
        VALUES (?, ?, ?, 'active')
      `, [ingredientId, new_stock, ingredient.min_stock_level]);
    } else if (new_stock > ingredient.min_stock_level && existingAlert) {
      // Resolve any existing low stock alert
      await query(`
        UPDATE low_stock_alerts 
        SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP
        WHERE ingredient_id = ? AND status = 'active'
      `, [ingredientId]);
    }

    const [updated] = await query('SELECT * FROM ingredients WHERE id = ?', [ingredientId]);
    res.json({ success: true, ingredient: updated });
  } catch (error) {
    throw error;
  }
});

// GET suppliers
export const getSuppliers = asyncHandler(async (req, res) => {
  const suppliers = await query(`
    SELECT 
      s.*,
      COUNT(i.id) as total_ingredients,
      SUM(CASE WHEN i.current_stock <= i.min_stock_level THEN 1 ELSE 0 END) as low_stock_count
    FROM suppliers s
    LEFT JOIN ingredients i ON s.id = i.supplier_id
    GROUP BY s.id
    ORDER BY s.name
  `);

  res.json(suppliers);
});

// ADD supplier
export const addSupplier = asyncHandler(async (req, res) => {
  const { name, contact_person, email, phone, address, city, delivery_days, payment_terms } = req.body;

  if (!name) {
    throw new ApiError(400, 'Supplier name is required');
  }

  try {
    const result = await query(`
      INSERT INTO suppliers (name, contact_person, email, phone, address, city, delivery_days, payment_terms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [name, contact_person || null, email || null, phone || null, address || null, city || null, delivery_days || null, payment_terms || null]);

    const [supplier] = await query('SELECT * FROM suppliers WHERE id = ?', [result.insertId]);
    res.status(201).json(supplier);
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      throw new ApiError(409, 'Supplier already exists');
    }
    throw error;
  }
});

// UPDATE supplier
export const updateSupplier = asyncHandler(async (req, res) => {
  const { supplierId } = req.params;
  const { name, contact_person, email, phone, address, city, delivery_days, payment_terms } = req.body;

  const [supplier] = await query('SELECT * FROM suppliers WHERE id = ?', [supplierId]);
  if (!supplier) {
    throw new ApiError(404, 'Supplier not found');
  }

  try {
    await query(`
      UPDATE suppliers 
      SET name = COALESCE(?, name),
          contact_person = ?,
          email = ?,
          phone = ?,
          address = ?,
          city = ?,
          delivery_days = ?,
          payment_terms = ?
      WHERE id = ?
    `, [name, contact_person, email, phone, address, city, delivery_days, payment_terms, supplierId]);

    const [updated] = await query('SELECT * FROM suppliers WHERE id = ?', [supplierId]);
    res.json(updated);
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      throw new ApiError(409, 'Supplier name already exists');
    }
    throw error;
  }
});

// GET stock adjustment history
export const getStockAdjustmentHistory = asyncHandler(async (req, res) => {
  const { ingredient_id, adjustment_type, limit = 100, offset = 0 } = req.query;

  let queryStr = `
    SELECT 
      sa.*,
      i.name as ingredient_name,
      i.unit,
      u.name as adjusted_by_name
    FROM stock_adjustments sa
    JOIN ingredients i ON sa.ingredient_id = i.id
    JOIN users u ON sa.adjusted_by = u.id
    WHERE 1=1
  `;

  const params = [];

  if (ingredient_id) {
    queryStr += ' AND sa.ingredient_id = ?';
    params.push(ingredient_id);
  }

  if (adjustment_type) {
    queryStr += ' AND sa.adjustment_type = ?';
    params.push(adjustment_type);
  }

  queryStr += ' ORDER BY sa.created_at DESC LIMIT ? OFFSET ?';
  params.push(parseInt(limit), parseInt(offset));

  const adjustments = await query(queryStr, params);
  const [total] = await query('SELECT COUNT(*) as count FROM stock_adjustments');

  res.json({ adjustments, total: total.count, limit, offset });
});

// GET inventory dashboard stats
export const getInventoryStats = asyncHandler(async (req, res) => {
  const [totalIngredients] = await query('SELECT COUNT(*) as count FROM ingredients');
  const [lowStockCount] = await query(
    'SELECT COUNT(*) as count FROM ingredients WHERE current_stock <= min_stock_level'
  );
  const [outOfStockCount] = await query(
    'SELECT COUNT(*) as count FROM ingredients WHERE current_stock = 0'
  );
  const [totalValue] = await query(
    'SELECT SUM(current_stock * cost_per_unit) as value FROM ingredients'
  );
  const lowStockIngredients = await query(`
    SELECT 
      i.id, i.name, i.current_stock, i.min_stock_level, i.unit,
      s.name as supplier_name, s.phone as supplier_phone
    FROM ingredients i
    LEFT JOIN suppliers s ON i.supplier_id = s.id
    WHERE i.current_stock <= i.min_stock_level
    ORDER BY i.current_stock ASC
  `);
  const [suppliersCount] = await query('SELECT COUNT(*) as count FROM suppliers');
  const recentAdjustments = await query(`
    SELECT 
      sa.*, i.name as ingredient_name, u.name as adjusted_by_name
    FROM stock_adjustments sa
    JOIN ingredients i ON sa.ingredient_id = i.id
    JOIN users u ON sa.adjusted_by = u.id
    ORDER BY sa.created_at DESC
    LIMIT 5
  `);

  const stats = {
    total_ingredients: totalIngredients.count,
    low_stock_count: lowStockCount.count,
    out_of_stock_count: outOfStockCount.count,
    total_inventory_value: totalValue.value || 0,
    low_stock_ingredients: lowStockIngredients,
    suppliers_count: suppliersCount.count,
    recent_adjustments: recentAdjustments
  };

  res.json(stats);
});

// DELETE ingredient (cascade to recipes)
export const deleteIngredient = asyncHandler(async (req, res) => {
  const { ingredientId } = req.params;

  const [ingredient] = await query('SELECT * FROM ingredients WHERE id = ?', [ingredientId]);
  if (!ingredient) {
    throw new ApiError(404, 'Ingredient not found');
  }

  await query('DELETE FROM recipe_ingredients WHERE ingredient_id = ?', [ingredientId]);
  await query('DELETE FROM stock_adjustments WHERE ingredient_id = ?', [ingredientId]);
  await query('DELETE FROM low_stock_alerts WHERE ingredient_id = ?', [ingredientId]);
  await query('DELETE FROM ingredients WHERE id = ?', [ingredientId]);

  res.json({ success: true, message: 'Ingredient deleted successfully' });
});
