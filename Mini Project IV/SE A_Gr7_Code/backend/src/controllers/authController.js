import { query } from "../config/db.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import {
  hashPassword,
  newSessionId,
  signToken,
  verifyPassword
} from "../services/authService.js";
import { ensureTableInfrastructure, syncTableOccupancyFromUsers } from "../utils/tableManagement.js";

const buildUserResponse = async (userId) => {
  const [user] = await query(
    `SELECT
       u.id,
       u.name,
       u.email,
       u.role,
       u.table_number AS tableNumber,
       s.id AS staffId,
       s.position AS staffPosition,
       s.department AS staffDepartment,
       s.employee_id AS employeeId,
       s.status AS staffStatus
     FROM users u
     LEFT JOIN staff s ON s.user_id = u.id
     WHERE u.id = ?`,
    [userId]
  );

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    tableNumber: user.tableNumber,
    isStaffMember: Boolean(user.staffId) && user.role === "customer",
    staffId: user.staffId || null,
    staffPosition: user.staffPosition || null,
    staffDepartment: user.staffDepartment || null,
    employeeId: user.employeeId || null,
    staffStatus: user.staffStatus || null
  };
};

const clearCustomerTableIfIdle = async (userId) => {
  const [customer] = await query(
    "SELECT table_number AS tableNumber FROM users WHERE id = ? AND role = 'customer'",
    [userId]
  );

  if (!customer?.tableNumber) return;

  const [openOrder] = await query(
    `SELECT id
     FROM orders
     WHERE customer_id = ?
       AND payment_status = 'unpaid'
       AND status IN ('pending', 'preparing', 'ready', 'served')
     LIMIT 1`,
    [userId]
  );

  if (openOrder) return;

  await ensureTableInfrastructure();

  const [table] = await query(
    "SELECT id, status, current_customer_id AS currentCustomerId FROM tables WHERE table_number = ?",
    [customer.tableNumber]
  );

  await query("UPDATE users SET table_number = NULL WHERE id = ?", [userId]);

  if (!table) return;

  await query(
    `UPDATE tables
     SET current_customer_id = NULL,
         status = CASE WHEN status = 'occupied' THEN 'empty' ELSE status END
     WHERE table_number = ?`,
    [customer.tableNumber]
  );

  if (table.status === "occupied" || Number(table.currentCustomerId) === Number(userId)) {
    await query(
      `INSERT INTO table_status_history (table_id, previous_status, new_status, changed_by)
       VALUES (?, ?, ?, ?)`,
      [table.id, table.status || "occupied", "empty", userId]
    );
  }
};

export const signup = asyncHandler(async (req, res) => {
  const { name, email, password, role, tableNumber, staffPasscode } = req.body;
  const STAFF_SIGNUP_PASSCODE = "12345";

  if (["kitchen", "manager"].includes(role) && staffPasscode !== STAFF_SIGNUP_PASSCODE) {
    throw new ApiError(403, "Invalid staff passcode");
  }

  const existing = await query("SELECT id FROM users WHERE email = ?", [email]);
  if (existing.length) {
    throw new ApiError(409, "Email already in use");
  }

  const hashedPassword = await hashPassword(password);
  const sessionId = newSessionId();

  const result = await query(
    `INSERT INTO users (name, email, password, role, table_number, session_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [name, email, hashedPassword, role, role === "customer" ? tableNumber : null, sessionId]
  );

  const token = signToken({
    id: result.insertId,
    role,
    sessionId,
    name,
    email
  });

  const user = await buildUserResponse(result.insertId);

  res.status(201).json({
    token,
    user
  });
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await buildUserResponse(req.user.id);
  res.json(user);
});

export const getTableAvailability = asyncHandler(async (_req, res) => {
  const { totalTables, tables } = await syncTableOccupancyFromUsers();
  const occupiedTableNumbers = tables
    .filter((table) => table.status === "occupied")
    .map((table) => Number(table.tableNumber));
  const dirtyTableNumbers = tables
    .filter((table) => table.status === "dirty")
    .map((table) => Number(table.tableNumber));
  const availableTableNumbers = tables
    .filter((table) => table.status === "empty")
    .map((table) => Number(table.tableNumber));

  res.json({
    totalTables,
    occupiedTableNumbers,
    dirtyTableNumbers,
    availableTableNumbers,
    tables
  });
});

export const updateMyTableNumber = asyncHandler(async (req, res) => {
  const { tableNumber } = req.body;

  if (req.user.role !== "customer") {
    throw new ApiError(403, "Only customers can update table number");
  }

  await ensureTableInfrastructure();

  const [existingUser] = await query(
    "SELECT table_number AS tableNumber FROM users WHERE id = ?",
    [req.user.id]
  );

  const [occupied] = await query(
    `SELECT id
     FROM users
     WHERE role = 'customer' AND table_number = ? AND id <> ?
     LIMIT 1`,
    [tableNumber, req.user.id]
  );

  if (occupied) {
    throw new ApiError(409, `Table ${tableNumber} is already occupied`);
  }

  await query("UPDATE users SET table_number = ? WHERE id = ?", [tableNumber, req.user.id]);
  await query(
    `UPDATE tables
     SET current_customer_id = ?, status = 'occupied'
     WHERE table_number = ?`,
    [req.user.id, tableNumber]
  );

  if (existingUser?.tableNumber && Number(existingUser.tableNumber) !== Number(tableNumber)) {
    await query(
      `UPDATE tables
       SET current_customer_id = NULL,
           status = CASE WHEN status = 'occupied' THEN 'empty' ELSE status END
       WHERE table_number = ?`,
      [existingUser.tableNumber]
    );
  }

  const user = await buildUserResponse(req.user.id);
  res.json(user);
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const rows = await query(
    "SELECT id, name, email, password, role, table_number FROM users WHERE email = ?",
    [email]
  );

  if (!rows.length) {
    throw new ApiError(401, "Invalid credentials");
  }

  const user = rows[0];
  let valid = await verifyPassword(password, user.password);

  // Backward-compatible path: previously seeded users might have plain-text passwords.
  if (!valid && user.password === password) {
    valid = true;
    const migratedHash = await hashPassword(password);
    await query("UPDATE users SET password = ? WHERE id = ?", [migratedHash, user.id]);
  }

  if (!valid) {
    throw new ApiError(401, "Invalid credentials");
  }

  const sessionId = newSessionId();
  await query("UPDATE users SET session_id = ? WHERE id = ?", [sessionId, user.id]);

  const token = signToken({
    id: user.id,
    role: user.role,
    sessionId,
    name: user.name,
    email: user.email
  });

  const authUser = await buildUserResponse(user.id);

  res.json({
    token,
    user: authUser
  });
});

export const logout = asyncHandler(async (req, res) => {
  await clearCustomerTableIfIdle(req.user.id);
  await query("UPDATE users SET session_id = NULL WHERE id = ?", [req.user.id]);

  res.json({ success: true, message: "Logged out successfully" });
});
