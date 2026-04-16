import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import * as staffController from "../controllers/staffController.js";

const router = Router();

// Middleware to check if user is manager
const managerOnly = (req, res, next) => {
  if (req.user.role !== 'manager') {
    return res.status(403).json({ message: 'Only managers can access staff management' });
  }
  next();
};

// STAFF routes
router.get('/me/tables', authenticate, staffController.getMyAssignedTables);
router.get('/staff', authenticate, managerOnly, staffController.getStaff);
router.get('/staff/stats', authenticate, managerOnly, staffController.getStaffStats);
router.get('/staff/:staffId', authenticate, managerOnly, staffController.getStaffById);
router.post('/staff', authenticate, managerOnly, staffController.addStaff);
router.patch('/staff/:staffId', authenticate, managerOnly, staffController.updateStaff);
router.delete('/staff/:staffId', authenticate, managerOnly, staffController.deleteStaff);

// SHIFT routes
router.post('/shifts', authenticate, managerOnly, staffController.scheduleShift);
router.get('/shifts', authenticate, managerOnly, staffController.getShifts);

// ATTENDANCE routes
router.post('/attendance/check-in', authenticate, staffController.checkIn);
router.post('/attendance/check-out', authenticate, staffController.checkOut);
router.get('/attendance', authenticate, managerOnly, staffController.getAttendance);

// PERFORMANCE routes
router.post('/performance', authenticate, managerOnly, staffController.addPerformanceMetric);
router.get('/performance', authenticate, managerOnly, staffController.getPerformanceMetrics);

// ROLE PERMISSIONS routes
router.get('/permissions', authenticate, managerOnly, staffController.getRolePermissions);
router.patch('/permissions', authenticate, managerOnly, staffController.updateRolePermissions);

export default router;
