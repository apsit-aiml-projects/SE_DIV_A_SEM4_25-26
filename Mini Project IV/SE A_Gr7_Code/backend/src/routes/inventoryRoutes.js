import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import * as inventoryController from "../controllers/inventoryController.js";

const router = Router();

// Middleware to check if user is manager
const managerOnly = (req, res, next) => {
  if (req.user.role !== 'manager') {
    return res.status(403).json({ message: 'Only managers can access inventory' });
  }
  next();
};

// INGREDIENT routes
router.get('/ingredients', authenticate, inventoryController.getInventory);
router.get('/ingredients/stats', authenticate, managerOnly, inventoryController.getInventoryStats);
router.get('/ingredients/:ingredientId', authenticate, inventoryController.getIngredientById);
router.post('/ingredients', authenticate, managerOnly, inventoryController.addIngredient);
router.patch('/ingredients/:ingredientId', authenticate, managerOnly, inventoryController.updateIngredient);
router.post('/ingredients/:ingredientId/adjust', authenticate, managerOnly, inventoryController.adjustStock);
router.delete('/ingredients/:ingredientId', authenticate, managerOnly, inventoryController.deleteIngredient);

// LOW STOCK ALERTS
router.get('/alerts/low-stock', authenticate, managerOnly, inventoryController.getLowStockAlerts);

// STOCK ADJUSTMENT HISTORY
router.get('/adjustments', authenticate, inventoryController.getStockAdjustmentHistory);

// SUPPLIER routes
router.get('/suppliers', authenticate, inventoryController.getSuppliers);
router.post('/suppliers', authenticate, managerOnly, inventoryController.addSupplier);
router.patch('/suppliers/:supplierId', authenticate, managerOnly, inventoryController.updateSupplier);

export default router;
