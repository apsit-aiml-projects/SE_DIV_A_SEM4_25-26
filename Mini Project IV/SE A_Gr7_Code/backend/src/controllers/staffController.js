import { query } from "../config/db.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { hashPassword } from "../services/authService.js";

const INTERNAL_STAFF_PASSWORD_PREFIX = "staff_";

const createManagedUserIfNeeded = async ({ user_id, name, email }) => {
  if (user_id) {
    const [existingUser] = await query("SELECT * FROM users WHERE id = ?", [user_id]);
    if (!existingUser) {
      throw new ApiError(404, "User not found");
    }
    return existingUser;
  }

  if (!name || !email) {
    throw new ApiError(400, "Either an existing User ID or name and email are required");
  }

  const [emailInUse] = await query("SELECT id FROM users WHERE email = ?", [email]);
  if (emailInUse) {
    throw new ApiError(409, "Email already exists. Use the existing user or choose another email");
  }

  const generatedPassword = `${INTERNAL_STAFF_PASSWORD_PREFIX}${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;
  const hashedPassword = await hashPassword(generatedPassword);

  const result = await query(
    `INSERT INTO users (name, email, password, role, table_number, session_id)
     VALUES (?, ?, ?, 'customer', NULL, NULL)`,
    [name, email, hashedPassword]
  );

  const [createdUser] = await query("SELECT * FROM users WHERE id = ?", [result.insertId]);
  return { user: createdUser, generatedPassword };
};

// GET all staff
export const getStaff = asyncHandler(async (req, res) => {
  const staff = await query(`
    SELECT 
      s.*,
      u.name as user_name,
      u.email,
      COUNT(DISTINCT a.id) as total_attendance_records,
      SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as days_present,
      SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as days_late,
      SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as days_absent
    FROM staff s
    JOIN users u ON s.user_id = u.id
    LEFT JOIN attendance a ON s.id = a.staff_id
    GROUP BY s.id
    ORDER BY s.department, s.position, u.name
  `);

  res.json(staff);
});

// GET staff by ID with attendance and shift details
export const getStaffById = asyncHandler(async (req, res) => {
  const { staffId } = req.params;

  const [staff] = await query(`
    SELECT 
      s.*,
      u.name as user_name,
      u.email
    FROM staff s
    JOIN users u ON s.user_id = u.id
    WHERE s.id = ?
  `, [staffId]);

  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }

  // Get recent attendance
  const attendance = await query(`
    SELECT * FROM attendance
    WHERE staff_id = ?
    ORDER BY created_at DESC
    LIMIT 30
  `, [staffId]);

  // Get scheduled shifts
  const shifts = await query(`
    SELECT * FROM shifts
    WHERE staff_id = ?
    ORDER BY shift_date DESC
    LIMIT 20
  `, [staffId]);

  // Get performance metrics
  const performance = await query(`
    SELECT * FROM performance_metrics
    WHERE staff_id = ?
    ORDER BY month DESC
  `, [staffId]);

  staff.recent_attendance = attendance;
  staff.scheduled_shifts = shifts;
  staff.performance_metrics = performance;

  res.json(staff);
});

// ADD staff member
export const addStaff = asyncHandler(async (req, res) => {
  const {
    user_id,
    name,
    email,
    position,
    department,
    phone,
    address,
    date_of_joining,
    salary
  } = req.body;

  if (!position || !department || !date_of_joining || !salary) {
    throw new ApiError(400, 'Missing required fields');
  }

  const managedUser = await createManagedUserIfNeeded({ user_id, name, email });
  const user = managedUser.user || managedUser;
  const generatedPassword = managedUser.generatedPassword || null;

  // Check if staff already exists for this user
  const [existingStaff] = await query('SELECT * FROM staff WHERE user_id = ?', [user.id]);
  if (existingStaff) {
    throw new ApiError(409, 'Staff record already exists for this user');
  }

  try {
    // Generate unique employee ID
    const [lastEmployee] = await query('SELECT employee_id FROM staff ORDER BY id DESC LIMIT 1');
    let nextId = 'EMP0001';
    if (lastEmployee) {
      const lastNum = parseInt(lastEmployee.employee_id.replace('EMP', ''));
      nextId = 'EMP' + String(lastNum + 1).padStart(4, '0');
    }

    const result = await query(`
      INSERT INTO staff (user_id, employee_id, position, department, phone, address, date_of_joining, salary, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `, [user.id, nextId, position, department, phone || null, address || null, date_of_joining, salary]);

    const [newStaff] = await query(`
      SELECT
        s.*,
        u.name as user_name,
        u.email
      FROM staff s
      JOIN users u ON s.user_id = u.id
      WHERE s.id = ?
    `, [result.insertId]);

    res.status(201).json({
      ...newStaff,
      temporaryPassword: generatedPassword
    });
  } catch (error) {
    throw error;
  }
});

// UPDATE staff information
export const updateStaff = asyncHandler(async (req, res) => {
  const { staffId } = req.params;
  const { name, email, position, department, phone, address, salary, status } = req.body;

  const [staff] = await query('SELECT * FROM staff WHERE id = ?', [staffId]);
  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }

  if (email) {
    const [existingUser] = await query(
      'SELECT id FROM users WHERE email = ? AND id <> ?',
      [email, staff.user_id]
    );
    if (existingUser) {
      throw new ApiError(409, 'Email already exists');
    }
  }

  await query(
    `UPDATE users
     SET name = COALESCE(?, name),
         email = COALESCE(?, email)
     WHERE id = ?`,
    [name, email, staff.user_id]
  );

  await query(`
    UPDATE staff 
    SET position = COALESCE(?, position),
        department = COALESCE(?, department),
        phone = ?,
        address = ?,
        salary = COALESCE(?, salary),
        status = COALESCE(?, status)
    WHERE id = ?
  `, [position, department, phone, address, salary, status, staffId]);

  const [updated] = await query(`
    SELECT
      s.*,
      u.name as user_name,
      u.email
    FROM staff s
    JOIN users u ON s.user_id = u.id
    WHERE s.id = ?
  `, [staffId]);
  res.json(updated);
});

// SCHEDULE shift
export const scheduleShift = asyncHandler(async (req, res) => {
  const { staff_id, shift_date, start_time, end_time, notes } = req.body;

  if (!staff_id || !shift_date || !start_time || !end_time) {
    throw new ApiError(400, 'Missing required fields');
  }

  const [staff] = await query('SELECT * FROM staff WHERE id = ?', [staff_id]);
  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }

  try {
    const result = await query(`
      INSERT INTO shifts (staff_id, shift_date, start_time, end_time, status, notes)
      VALUES (?, ?, ?, ?, 'scheduled', ?)
    `, [staff_id, shift_date, start_time, end_time, notes || null]);

    const [shift] = await query('SELECT * FROM shifts WHERE id = ?', [result.insertId]);
    res.status(201).json(shift);
  } catch (error) {
    throw error;
  }
});

// GET shifts for specific date or staff
export const getShifts = asyncHandler(async (req, res) => {
  const { staff_id, shift_date, status, limit = 100, offset = 0 } = req.query;

  let queryStr = `
    SELECT 
      sh.*,
      s.user_id,
      u.name as staff_name,
      u.email,
      s.position,
      s.department
    FROM shifts sh
    JOIN staff s ON sh.staff_id = s.id
    JOIN users u ON s.user_id = u.id
    WHERE 1=1
  `;

  const params = [];

  if (staff_id) {
    queryStr += ' AND sh.staff_id = ?';
    params.push(staff_id);
  }

  if (shift_date) {
    queryStr += ' AND sh.shift_date = ?';
    params.push(shift_date);
  }

  if (status) {
    queryStr += ' AND sh.status = ?';
    params.push(status);
  }

  queryStr += ' ORDER BY sh.shift_date DESC, sh.start_time ASC LIMIT ? OFFSET ?';
  params.push(parseInt(limit), parseInt(offset));

  const shifts = await query(queryStr, params);
  const [totalCount] = await query('SELECT COUNT(*) as count FROM shifts');

  res.json({ shifts, total: totalCount.count, limit, offset });
});

// CHECK IN staff
export const checkIn = asyncHandler(async (req, res) => {
  const { staff_id } = req.body;

  if (!staff_id) {
    throw new ApiError(400, 'Staff ID is required');
  }

  const [staff] = await query('SELECT * FROM staff WHERE id = ?', [staff_id]);
  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }

  const today = new Date().toISOString().split('T')[0];

  // Check if already checked in today
  const [existingCheckin] = await query(
    'SELECT * FROM attendance WHERE staff_id = ? AND created_at LIKE ?',
    [staff_id, today + '%']
  );

  if (existingCheckin) {
    throw new ApiError(409, 'Already checked in today');
  }

  try {
    const result = await query(`
      INSERT INTO attendance (staff_id, check_in_time, status)
      VALUES (?, ?, 'present')
    `, [staff_id, new Date().toISOString()]);

    const [attendance] = await query('SELECT * FROM attendance WHERE id = ?', [result.insertId]);
    res.status(201).json(attendance);
  } catch (error) {
    throw error;
  }
});

// CHECK OUT staff
export const checkOut = asyncHandler(async (req, res) => {
  const { staff_id } = req.body;

  if (!staff_id) {
    throw new ApiError(400, 'Staff ID is required');
  }

  const today = new Date().toISOString().split('T')[0];

  const [attendance] = await query(
    'SELECT * FROM attendance WHERE staff_id = ? AND created_at LIKE ? AND check_out_time IS NULL',
    [staff_id, today + '%']
  );

  if (!attendance) {
    throw new ApiError(404, 'No active check-in found for today');
  }

  const checkOutTime = new Date().toISOString();
  const checkInTime = new Date(attendance.check_in_time);
  const hoursWorked = (new Date(checkOutTime) - checkInTime) / (1000 * 60 * 60);

  await query(`
    UPDATE attendance 
    SET check_out_time = ?, hours_worked = ?, status = ?
    WHERE id = ?
  `, [checkOutTime, hoursWorked.toFixed(2), 'present', attendance.id]);

  const [updated] = await query('SELECT * FROM attendance WHERE id = ?', [attendance.id]);
  res.json(updated);
});

// GET attendance records
export const getAttendance = asyncHandler(async (req, res) => {
  const { staff_id, month, limit = 100, offset = 0 } = req.query;

  let queryStr = `
    SELECT 
      a.*,
      s.user_id,
      u.name as staff_name,
      s.position
    FROM attendance a
    JOIN staff s ON a.staff_id = s.id
    JOIN users u ON s.user_id = u.id
    WHERE 1=1
  `;

  const params = [];

  if (staff_id) {
    queryStr += ' AND a.staff_id = ?';
    params.push(staff_id);
  }

  if (month) {
    queryStr += ' AND strftime("%Y-%m", a.created_at) = ?';
    params.push(month);
  }

  queryStr += ' ORDER BY a.created_at DESC LIMIT ? OFFSET ?';
  params.push(parseInt(limit), parseInt(offset));

  const attendance = await query(queryStr, params);
  const [totalCount] = await query('SELECT COUNT(*) as count FROM attendance');

  res.json({ attendance, total: totalCount.count, limit, offset });
});

// ADD performance metric
export const addPerformanceMetric = asyncHandler(async (req, res) => {
  const { staff_id, metric_type, metric_value, month, notes } = req.body;

  if (!staff_id || !metric_type || metric_value === undefined || !month) {
    throw new ApiError(400, 'Missing required fields');
  }

  const [staff] = await query('SELECT * FROM staff WHERE id = ?', [staff_id]);
  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }

  try {
    const result = await query(`
      INSERT INTO performance_metrics (staff_id, metric_type, metric_value, month, notes)
      VALUES (?, ?, ?, ?, ?)
    `, [staff_id, metric_type, metric_value, month, notes || null]);

    const [metric] = await query('SELECT * FROM performance_metrics WHERE id = ?', [result.insertId]);
    res.status(201).json(metric);
  } catch (error) {
    throw error;
  }
});

// GET performance metrics
export const getPerformanceMetrics = asyncHandler(async (req, res) => {
  const { staff_id, metric_type, month } = req.query;

  let queryStr = `
    SELECT 
      pm.*,
      u.name as staff_name,
      s.position,
      s.department
    FROM performance_metrics pm
    JOIN staff s ON pm.staff_id = s.id
    JOIN users u ON s.user_id = u.id
    WHERE 1=1
  `;

  const params = [];

  if (staff_id) {
    queryStr += ' AND pm.staff_id = ?';
    params.push(staff_id);
  }

  if (metric_type) {
    queryStr += ' AND pm.metric_type = ?';
    params.push(metric_type);
  }

  if (month) {
    queryStr += ' AND pm.month = ?';
    params.push(month);
  }

  queryStr += ' ORDER BY pm.month DESC, pm.staff_id';

  const metrics = await query(queryStr, params);
  res.json(metrics);
});

// GET role permissions
export const getRolePermissions = asyncHandler(async (req, res) => {
  const permissions = await query('SELECT * FROM role_permissions ORDER BY role');
  res.json(permissions);
});

// UPDATE role permissions
export const updateRolePermissions = asyncHandler(async (req, res) => {
  const { role, permissions } = req.body;

  if (!role || !permissions) {
    throw new ApiError(400, 'Role and permissions are required');
  }

  const [existing] = await query('SELECT * FROM role_permissions WHERE role = ?', [role]);

  if (existing) {
    await query('UPDATE role_permissions SET permissions = ? WHERE role = ?', [permissions, role]);
  } else {
    await query('INSERT INTO role_permissions (role, permissions) VALUES (?, ?)', [role, permissions]);
  }

  const [updated] = await query('SELECT * FROM role_permissions WHERE role = ?', [role]);
  res.json(updated);
});

// GET staff dashboard stats
export const getStaffStats = asyncHandler(async (req, res) => {
  const [totalStaff] = await query('SELECT COUNT(*) as count FROM staff');
  const [activeStaff] = await query('SELECT COUNT(*) as count FROM staff WHERE status = "active"');
  const [onLeaveStaff] = await query('SELECT COUNT(*) as count FROM staff WHERE status = "on_leave"');
  const [todayPresent] = await query(`
    SELECT COUNT(DISTINCT a.staff_id) as count 
    FROM attendance a 
    WHERE DATE(a.check_in_time) = DATE('now')
  `);
  const [todayAbsent] = await query(`
    SELECT COUNT(DISTINCT s.id) as count
    FROM staff s
    WHERE NOT EXISTS (
      SELECT 1 FROM attendance a 
      WHERE a.staff_id = s.id AND DATE(a.check_in_time) = DATE('now')
    ) AND s.status = 'active'
  `);
  const departments = await query(`
    SELECT department, COUNT(*) as count
    FROM staff
    WHERE status = 'active'
    GROUP BY department
  `);
  const upcomingShifts = await query(`
    SELECT sh.*, u.name as staff_name, s.position
    FROM shifts sh
    JOIN staff s ON sh.staff_id = s.id
    JOIN users u ON s.user_id = u.id
    WHERE sh.shift_date >= DATE('now')
    ORDER BY sh.shift_date, sh.start_time
    LIMIT 10
  `);
  const [avgSalary] = await query('SELECT AVG(salary) as avg_salary FROM staff');

  const stats = {
    total_staff: totalStaff.count,
    active_staff: activeStaff.count,
    on_leave_staff: onLeaveStaff.count,
    today_present: todayPresent.count,
    today_absent: todayAbsent.count,
    departments: departments,
    upcoming_shifts: upcomingShifts,
    average_salary: avgSalary.avg_salary || 0
  };

  res.json(stats);
});

export const getMyAssignedTables = asyncHandler(async (req, res) => {
  const [staffMember] = await query(
    `SELECT
       s.id,
       s.employee_id AS employeeId,
       s.position,
       s.department,
       s.status,
       u.name AS userName,
       u.email
     FROM staff s
     JOIN users u ON u.id = s.user_id
     WHERE s.user_id = ?`,
    [req.user.id]
  );

  if (!staffMember) {
    throw new ApiError(403, "This account is not linked to a staff profile");
  }

  const tables = await query(
    `SELECT
       t.id,
       t.table_number AS tableNumber,
       t.status,
       t.capacity,
       t.section,
       t.current_customer_id AS currentCustomerId,
       customer.name AS currentCustomerName,
       (
         SELECT COUNT(*)
         FROM orders o
         JOIN users order_customer ON order_customer.id = o.customer_id
         WHERE order_customer.table_number = t.table_number
           AND o.status IN ('pending', 'preparing', 'ready', 'served')
           AND o.payment_status = 'unpaid'
       ) AS activeOrders,
       (
         SELECT GROUP_CONCAT(DISTINCT o.status)
         FROM orders o
         JOIN users order_customer ON order_customer.id = o.customer_id
         WHERE order_customer.table_number = t.table_number
           AND o.status IN ('pending', 'preparing', 'ready', 'served')
           AND o.payment_status = 'unpaid'
       ) AS activeOrderStatuses
     FROM tables t
     LEFT JOIN users customer ON customer.id = t.current_customer_id
     WHERE t.assigned_waiter_staff_id = ?
     ORDER BY t.table_number ASC`,
    [staffMember.id]
  );

  res.json({
    staff: staffMember,
    tables
  });
});

// DELETE staff
export const deleteStaff = asyncHandler(async (req, res) => {
  const { staffId } = req.params;

  const [staff] = await query('SELECT * FROM staff WHERE id = ?', [staffId]);
  if (!staff) {
    throw new ApiError(404, 'Staff member not found');
  }

  // Soft delete - set status to inactive
  await query('UPDATE staff SET status = "inactive" WHERE id = ?', [staffId]);

  res.json({ success: true, message: 'Staff member marked as inactive' });
});
