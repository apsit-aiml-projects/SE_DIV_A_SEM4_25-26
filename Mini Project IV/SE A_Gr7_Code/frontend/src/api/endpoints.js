import api from "./client";

export const signupRequest = (payload) => api.post("/auth/signup", payload);
export const loginRequest = (payload) => api.post("/auth/login", payload);
export const logoutRequest = () => api.post("/auth/logout");
export const getMeRequest = () => api.get("/auth/me");
export const getTableAvailability = () => api.get("/auth/tables/availability");
export const updateMyTableNumber = (tableNumber) =>
  api.patch("/auth/me/table-number", { tableNumber });

export const getMenu = () => api.get("/menu");

export const createOrder = (payload) => api.post("/orders", payload);
export const getMyOrders = () => api.get("/orders/me");
export const getKitchenOrders = () => api.get("/orders/kitchen");
export const getManagerOrders = () => api.get("/orders/manager");
export const updateKitchenStatus = (orderId, status) =>
  api.patch(`/orders/${orderId}/kitchen-status`, { status });
export const markServed = (orderId) => api.patch(`/orders/${orderId}/serve`);
export const updatePayment = (orderId, paymentStatus) =>
  api.patch(`/orders/${orderId}/payment`, { paymentStatus });
export const payMyOrder = (orderId, paymentMethod = "upi") =>
  api.patch(`/orders/${orderId}/pay`, { paymentMethod });
export const getPayments = () => api.get("/orders/payments");
export const callWaiter = (message) => api.post("/orders/waiter-call", { message });
export const getWaiterCalls = () => api.get("/orders/waiter-calls");
export const resolveWaiterCall = (callId) => api.patch(`/orders/waiter-calls/${callId}/resolve`);

export const getAnalytics = () => api.get("/analytics/overview");

export const submitFeedback = (payload) => api.post("/feedback", payload);
export const getFeedback = () => api.get("/feedback");

export const markTableCleaned = (tableNumber) =>
  api.patch(`/orders/tables/${tableNumber}/cleaned`);
export const assignWaiterToTable = (tableNumber, staffId) =>
  api.patch(`/orders/tables/${tableNumber}/waiter`, { staffId });

// INVENTORY ENDPOINTS
export const getInventory = () => api.get("/inventory/ingredients");
export const getInventoryStats = () => api.get("/inventory/ingredients/stats");
export const getIngredientById = (ingredientId) => api.get(`/inventory/ingredients/${ingredientId}`);
export const addIngredient = (payload) => api.post("/inventory/ingredients", payload);
export const updateIngredient = (ingredientId, payload) => api.patch(`/inventory/ingredients/${ingredientId}`, payload);
export const adjustStock = (ingredientId, payload) => api.post(`/inventory/ingredients/${ingredientId}/adjust`, payload);
export const deleteIngredient = (ingredientId) => api.delete(`/inventory/ingredients/${ingredientId}`);
export const getLowStockAlerts = () => api.get("/inventory/alerts/low-stock");
export const getStockAdjustmentHistory = (params) => api.get("/inventory/adjustments", { params });
export const getSuppliers = () => api.get("/inventory/suppliers");
export const addSupplier = (payload) => api.post("/inventory/suppliers", payload);
export const updateSupplier = (supplierId, payload) => api.patch(`/inventory/suppliers/${supplierId}`, payload);

// STAFF ENDPOINTS
export const getStaff = () => api.get("/staff/staff");
export const getStaffStats = () => api.get("/staff/staff/stats");
export const getStaffById = (staffId) => api.get(`/staff/staff/${staffId}`);
export const getMyStaffTables = () => api.get("/staff/me/tables");
export const addStaff = (payload) => api.post("/staff/staff", payload);
export const updateStaff = (staffId, payload) => api.patch(`/staff/staff/${staffId}`, payload);
export const deleteStaff = (staffId) => api.delete(`/staff/staff/${staffId}`);
export const scheduleShift = (payload) => api.post("/staff/shifts", payload);
export const getShifts = (params) => api.get("/staff/shifts", { params });
export const checkIn = (payload) => api.post("/staff/attendance/check-in", payload);
export const checkOut = (payload) => api.post("/staff/attendance/check-out", payload);
export const getAttendance = (params) => api.get("/staff/attendance", { params });
export const addPerformanceMetric = (payload) => api.post("/staff/performance", payload);
export const getPerformanceMetrics = (params) => api.get("/staff/performance", { params });
export const getRolePermissions = () => api.get("/staff/permissions");
export const updateRolePermissions = (payload) => api.patch("/staff/permissions", payload);

// PROMO ENDPOINTS
export const validatePromoCode = (payload) => api.post("/promo/validate", payload);
export const getPromoCodes = () => api.get("/promo");
export const createPromoCode = (payload) => api.post("/promo", payload);
export const updatePromoCode = (promoId, payload) => api.patch(`/promo/${promoId}`, payload);
export const deletePromoCode = (promoId) => api.delete(`/promo/${promoId}`);
export const getBillingSettings = () => api.get("/promo/billing-settings");
export const updateBillingSettings = (payload) => api.patch("/promo/billing-settings", payload);
export const getNotifications = (params) => api.get("/promo/notifications", { params });
export const markNotificationRead = (notificationId) => api.patch(`/promo/notifications/${notificationId}/read`);
