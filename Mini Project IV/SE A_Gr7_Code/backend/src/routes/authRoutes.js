import { Router } from "express";
import { body } from "express-validator";
import {
  getMe,
  getTableAvailability,
  login,
  logout,
  signup,
  updateMyTableNumber
} from "../controllers/authController.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { validateRequest } from "../middleware/validate.js";

const router = Router();

router.post(
  "/signup",
  body("name").trim().notEmpty(),
  body("email").isEmail().normalizeEmail(),
  body("password").isLength({ min: 8 }),
  body("role").isIn(["customer", "kitchen", "manager"]),
  body("tableNumber").optional().isInt({ min: 1 }),
  validateRequest,
  signup
);

router.post(
  "/login",
  body("email").isEmail().normalizeEmail(),
  body("password").isString().notEmpty(),
  validateRequest,
  login
);

router.post("/logout", authenticate, logout);
router.get("/me", authenticate, getMe);
// Allow both customers and managers to fetch table availability.
// Customers use this to pick a table, while managers use it for oversight.
router.get(
  "/tables/availability",
  authenticate,
  authorize("customer", "manager"),
  getTableAvailability
);
router.patch(
  "/me/table-number",
  authenticate,
  body("tableNumber").isInt({ min: 1, max: 200 }),
  validateRequest,
  updateMyTableNumber
);

export default router;
