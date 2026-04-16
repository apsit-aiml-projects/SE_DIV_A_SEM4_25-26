// This file is deprecated and no longer used
export default {};

// Get all tables with current status (for floor plan)
export const getFloorPlan = asyncHandler(async (req, res) => {
  const tables = await db.all(`
    SELECT 
      id,
      table_number,
      capacity,
      section,
      x_position,
      y_position,
      status,
      current_customer_id,
      last_status_change
    FROM tables
    ORDER BY section, y_position, x_position
  `);

  if (!tables) {
    throw new ApiError(500, "Failed to fetch floor plan");
  }

  res.json({
    success: true,
    data: tables
  });
});

// Get table availability by section
export const getTableAvailability = asyncHandler(async (req, res) => {
  const { section } = req.query;
  
  let query = `
    SELECT 
      id,
      table_number,
      capacity,
      section,
      status
    FROM tables
    WHERE status IN ('empty', 'ready')
  `;
  
  if (section) {
    query += ` AND section = ?`;
  }
  
  query += ` ORDER BY capacity`;
  
  const params = section ? [section] : [];
  const tables = await db.all(query, params);

  if (!tables) {
    throw new ApiError(500, "Failed to fetch available tables");
  }

  res.json({
    success: true,
    data: tables,
    count: tables.length
  });
});

// Update table status (manager/kitchen staff)
export const updateTableStatus = asyncHandler(async (req, res) => {
  const { tableId } = req.params;
  const { status } = req.body;

  const validStatuses = ['empty', 'occupied', 'dirty', 'ready'];
  if (!validStatuses.includes(status)) {
    throw new ApiError(400, `Invalid status. Must be one of: ${validStatuses.join(', ')}`);
  }

  const table = await db.get('SELECT * FROM tables WHERE id = ?', [tableId]);
  
  if (!table) {
    throw new ApiError(404, "Table not found");
  }

  const previousStatus = table.status;

  // Update table status
  await db.run(
    `UPDATE tables SET status = ?, last_status_change = CURRENT_TIMESTAMP WHERE id = ?`,
    [status, tableId]
  );

  // Log status change
  await db.run(
    `INSERT INTO table_status_history (table_id, previous_status, new_status, changed_by) 
     VALUES (?, ?, ?, ?)`,
    [tableId, previousStatus, status, req.user.id]
  );

  const updatedTable = await db.get('SELECT * FROM tables WHERE id = ?', [tableId]);

  res.json({
    success: true,
    message: `Table ${table.table_number} status updated to ${status}`,
    data: updatedTable
  });
});

// Mark table as occupied when customer selects it
export const assignTableToCustomer = asyncHandler(async (req, res) => {
  const { tableId } = req.params;
  const customerId = req.user.id;

  const table = await db.get('SELECT * FROM tables WHERE id = ?', [tableId]);
  
  if (!table) {
    throw new ApiError(404, "Table not found");
  }

  if (table.status === 'occupied') {
    throw new ApiError(409, "Table is already occupied");
  }

  // Update table to occupied and assign customer
  await db.run(
    `UPDATE tables SET status = 'occupied', current_customer_id = ?, last_status_change = CURRENT_TIMESTAMP WHERE id = ?`,
    [customerId, tableId]
  );

  // Log status change
  await db.run(
    `INSERT INTO table_status_history (table_id, previous_status, new_status, changed_by) 
     VALUES (?, ?, ?, ?)`,
    [tableId, table.status, 'occupied', customerId]
  );

  res.json({
    success: true,
    message: `Successfully assigned table ${table.table_number}`,
    data: { table_id: tableId, table_number: table.table_number }
  });
});

// Get table statistics for manager dashboard
export const getTableStats = asyncHandler(async (req, res) => {
  const stats = await db.get(`
    SELECT
      COUNT(*) as total_tables,
      SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) as occupied_count,
      SUM(CASE WHEN status = 'empty' THEN 1 ELSE 0 END) as empty_count,
      SUM(CASE WHEN status = 'dirty' THEN 1 ELSE 0 END) as dirty_count,
      SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END) as ready_count,
      ROUND(SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) * 100.0 / COUNT(*), 1) as occupancy_rate
    FROM tables
  `);

  const sectionStats = await db.all(`
    SELECT
      section,
      COUNT(*) as tables_in_section,
      SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) as occupied,
      SUM(CASE WHEN status = 'empty' THEN 1 ELSE 0 END) as empty,
      SUM(CASE WHEN status = 'dirty' THEN 1 ELSE 0 END) as dirty,
      SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END) as ready
    FROM tables
    GROUP BY section
    ORDER BY section
  `);

  res.json({
    success: true,
    data: {
      overall: stats,
      bySection: sectionStats
    }
  });
});

// Get tables needing cleaning
export const getDirtyTables = asyncHandler(async (req, res) => {
  const tables = await db.all(`
    SELECT 
      id,
      table_number,
      capacity,
      section,
      last_status_change
    FROM tables
    WHERE status = 'dirty'
    ORDER BY last_status_change DESC
  `);

  res.json({
    success: true,
    data: tables,
    count: tables.length
  });
});

// Get detailed table status with tied orders
export const getTableDetails = asyncHandler(async (req, res) => {
  const { tableNumber } = req.params;

  const table = await db.get(
    'SELECT * FROM tables WHERE table_number = ?',
    [tableNumber]
  );

  if (!table) {
    throw new ApiError(404, "Table not found");
  }

  // Get active orders for this table
  const orders = await db.all(`
    SELECT o.*, u.name as customer_name
    FROM orders o
    JOIN users u ON o.customer_id = u.id
    WHERE u.table_number = ? AND o.status IN ('pending', 'preparing', 'ready')
    ORDER BY o.created_at DESC
  `, [tableNumber]);

  res.json({
    success: true,
    data: {
      table,
      orders: orders || []
    }
  });
});
