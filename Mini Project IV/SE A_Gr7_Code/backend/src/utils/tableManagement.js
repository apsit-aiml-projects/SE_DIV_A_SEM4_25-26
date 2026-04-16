import { query } from "../config/db.js";

const DEFAULT_TOTAL_TABLES = 10;

export const getTotalTablesCount = () => {
  const totalTables = Number(process.env.TOTAL_TABLES || DEFAULT_TOTAL_TABLES);
  return Number.isInteger(totalTables) && totalTables > 0 ? totalTables : DEFAULT_TOTAL_TABLES;
};

export const ensureTableInfrastructure = async () => {
  const totalTables = getTotalTablesCount();

  await query(`
    CREATE TABLE IF NOT EXISTS tables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_number INTEGER NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'empty'
        CHECK (status IN ('empty', 'occupied', 'dirty', 'reserved', 'unavailable')),
      capacity INTEGER DEFAULT 4,
      section TEXT,
      current_customer_id INTEGER,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (current_customer_id) REFERENCES users(id)
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS table_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_id INTEGER NOT NULL,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      changed_by INTEGER,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (table_id) REFERENCES tables(id),
      FOREIGN KEY (changed_by) REFERENCES users(id)
    )
  `);

  const tableColumns = await query("PRAGMA table_info(tables)");
  if (!tableColumns.some((column) => column.name === "assigned_waiter_staff_id")) {
    await query("ALTER TABLE tables ADD COLUMN assigned_waiter_staff_id INTEGER");
  }

  for (let tableNumber = 1; tableNumber <= totalTables; tableNumber += 1) {
    await query(
      `INSERT OR IGNORE INTO tables (table_number, status, capacity)
       VALUES (?, 'empty', 4)`,
      [tableNumber]
    );
  }

  return totalTables;
};

export const syncTableOccupancyFromUsers = async () => {
  const configuredTotalTables = await ensureTableInfrastructure();

  const occupiedRows = await query(
    `SELECT id, table_number AS tableNumber
     FROM users
     WHERE role = 'customer'
       AND table_number IS NOT NULL
       AND (
         session_id IS NOT NULL
         OR EXISTS (
           SELECT 1
           FROM orders o
           WHERE o.customer_id = users.id
             AND o.payment_status = 'unpaid'
             AND o.status IN ('pending', 'preparing', 'ready', 'served')
         )
       )`
  );

  const occupiedMap = new Map(
    occupiedRows
      .map((row) => [Number(row.tableNumber), Number(row.id)])
      .filter(([tableNumber, customerId]) => Number.isInteger(tableNumber) && Number.isInteger(customerId))
  );

  const tables = await query(`SELECT id, table_number AS tableNumber, status, current_customer_id AS currentCustomerId FROM tables`);

  for (const table of tables) {
    const currentCustomerId = occupiedMap.get(Number(table.tableNumber));

    if (currentCustomerId) {
      if (table.status !== "occupied" || Number(table.currentCustomerId) !== currentCustomerId) {
        await query(
          `UPDATE tables
           SET status = 'occupied', current_customer_id = ?
           WHERE table_number = ?`,
          [currentCustomerId, table.tableNumber]
        );
      }
      continue;
    }

    if (table.status === "occupied" || table.currentCustomerId) {
      await query(
        `UPDATE tables
         SET status = CASE WHEN status = 'occupied' THEN 'empty' ELSE status END,
             current_customer_id = NULL
         WHERE table_number = ?`,
        [table.tableNumber]
      );
    }
  }

  const tableRows = await query(
    `SELECT
       t.id,
       t.table_number AS tableNumber,
       t.status,
       t.capacity,
       t.section,
       t.current_customer_id AS currentCustomerId,
       t.assigned_waiter_staff_id AS assignedWaiterStaffId,
       u.name AS currentCustomerName,
       waiter_user.name AS assignedWaiterName
     FROM tables t
     LEFT JOIN users u ON u.id = t.current_customer_id
     LEFT JOIN staff waiter_staff ON waiter_staff.id = t.assigned_waiter_staff_id
     LEFT JOIN users waiter_user ON waiter_user.id = waiter_staff.user_id
     ORDER BY t.table_number ASC`
  );

  return {
    totalTables: Math.max(configuredTotalTables, tableRows.length),
    tables: tableRows
  };
};
