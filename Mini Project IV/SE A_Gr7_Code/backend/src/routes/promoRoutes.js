import { Router } from "express";
import {
  validatePromoCode,
  createPromoCode,
  getPromoCodes,
  updatePromoCode,
  deletePromoCode,
  getBillingSettings,
  updateBillingSettings,
  getNotifications,
  markNotificationRead
} from "../controllers/promoController.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { validateRequest } from "../middleware/validate.js";
import { body } from "express-validator";

const router = Router();

// All routes require authentication
router.use(authenticate);

// ============================================
// PROMO CODE ROUTES (Manager only)
// ============================================

router.post(
  "/validate",
  [
    body("code").notEmpty().withMessage("Promo code is required"),
    body("orderAmount").isNumeric().withMessage("Order amount must be numeric")
  ],
  validateRequest,
  validatePromoCode
);

router.get("/", authorize("manager"), getPromoCodes);

router.post(
  "/",
  authorize("manager"),
  [
    body("code").notEmpty().withMessage("Code is required"),
    body("description").notEmpty().withMessage("Description is required"),
    body("discountType").isIn(['percentage', 'fixed_amount']).withMessage("Invalid discount type"),
    body("discountValue").isNumeric().withMessage("Discount value must be numeric"),
    body("validFrom").isISO8601().withMessage("Valid from date is required"),
    body("validUntil").isISO8601().withMessage("Valid until date is required")
  ],
  validateRequest,
  createPromoCode
);

router.patch(
  "/:id",
  authorize("manager"),
  [
    body("discountValue").optional().isNumeric().withMessage("Discount value must be numeric"),
    body("minOrderAmount").optional().isNumeric().withMessage("Min order amount must be numeric"),
    body("maxDiscountAmount").optional().isNumeric().withMessage("Max discount amount must be numeric"),
    body("usageLimit").optional().isInt({ min: 1 }).withMessage("Usage limit must be a positive integer")
  ],
  validateRequest,
  updatePromoCode
);

router.delete("/:id", authorize("manager"), deletePromoCode);

// ============================================
// BILLING SETTINGS ROUTES (Manager only)
// ============================================

router.get("/billing-settings", authorize("manager"), getBillingSettings);

router.patch(
  "/billing-settings",
  authorize("manager"),
  [
    body("gst_rate").optional().isFloat({ min: 0, max: 1 }).withMessage("GST rate must be between 0 and 1"),
    body("service_charge_rate").optional().isFloat({ min: 0, max: 1 }).withMessage("Service charge rate must be between 0 and 1"),
    body("enable_gst").optional().isBoolean().withMessage("Enable GST must be boolean"),
    body("enable_service_charge").optional().isBoolean().withMessage("Enable service charge must be boolean")
  ],
  validateRequest,
  updateBillingSettings
);

// ============================================
// NOTIFICATION ROUTES (All authenticated users)
// ============================================

router.get("/notifications", getNotifications);

router.patch("/notifications/:id/read", markNotificationRead);

export default router;