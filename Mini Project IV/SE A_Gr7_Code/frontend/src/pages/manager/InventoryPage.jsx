import { useEffect, useMemo, useState } from "react";
import ManagerShell from "../../components/ManagerShell";
import {
  addIngredient,
  adjustStock,
  deleteIngredient,
  getInventory,
  getInventoryStats,
  getLowStockAlerts,
  getStockAdjustmentHistory,
  getSuppliers
} from "../../api/endpoints";

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(Number(value || 0));

const emptyIngredient = {
  name: "",
  category: "",
  unit: "",
  current_stock: 0,
  min_stock_level: 0,
  reorder_quantity: 0,
  cost_per_unit: 0,
  supplier_id: ""
};

const emptyAdjustment = {
  ingredient_id: "",
  adjustment_type: "purchase",
  quantity_change: "",
  reason: ""
};

export default function InventoryPage() {
  const [activeTab, setActiveTab] = useState("ingredients");
  const [ingredients, setIngredients] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [stats, setStats] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showIngredientForm, setShowIngredientForm] = useState(false);
  const [ingredientForm, setIngredientForm] = useState(emptyIngredient);
  const [adjustmentForm, setAdjustmentForm] = useState(emptyAdjustment);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const fetchData = async () => {
    setLoading(true);
    setError("");

    try {
      const [inventoryRes, suppliersRes, statsRes, alertsRes, historyRes] = await Promise.all([
        getInventory(),
        getSuppliers(),
        getInventoryStats(),
        getLowStockAlerts(),
        getStockAdjustmentHistory({ limit: 12 })
      ]);

      setIngredients(inventoryRes.data || []);
      setSuppliers(suppliersRes.data || []);
      setStats(statsRes.data || null);
      setAlerts(alertsRes.data || []);
      setHistory(historyRes.data?.adjustments || []);
    } catch (loadError) {
      setError(loadError?.response?.data?.message || "Unable to load inventory data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const lowStockNames = useMemo(
    () => new Set((alerts || []).map((item) => item.ingredient_name)),
    [alerts]
  );

  const handleAddIngredient = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      await addIngredient({
        ...ingredientForm,
        supplier_id: ingredientForm.supplier_id || null
      });
      setIngredientForm(emptyIngredient);
      setShowIngredientForm(false);
      setMessage("Ingredient added successfully.");
      await fetchData();
    } catch (submitError) {
      setError(submitError?.response?.data?.message || "Unable to add ingredient.");
    }
  };

  const handleAdjustStock = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      await adjustStock(adjustmentForm.ingredient_id, {
        adjustment_type: adjustmentForm.adjustment_type,
        quantity_change: Number(adjustmentForm.quantity_change),
        reason: adjustmentForm.reason
      });
      setAdjustmentForm(emptyAdjustment);
      setMessage("Stock updated successfully.");
      await fetchData();
    } catch (submitError) {
      setError(submitError?.response?.data?.message || "Unable to adjust stock.");
    }
  };

  const handleDeleteIngredient = async (ingredientId) => {
    if (!window.confirm("Delete this ingredient?")) return;

    setError("");
    setMessage("");

    try {
      await deleteIngredient(ingredientId);
      setMessage("Ingredient deleted successfully.");
      await fetchData();
    } catch (deleteError) {
      setError(deleteError?.response?.data?.message || "Unable to delete ingredient.");
    }
  };

  return (
    <ManagerShell title="Inventory Management">
      <div className="mx-auto max-w-7xl">
        {error && (
          <div className="mb-4 rounded-lg border border-red-600 bg-red-600/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-4 rounded-lg border border-emerald-600 bg-emerald-600/10 px-4 py-3 text-sm text-emerald-200">
            {message}
          </div>
        )}

        <div className="mb-8 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white">Inventory Control</h1>
            <p className="mt-1 text-sm text-slate-300">
              Watch low-stock items, record stock movement, and keep supplier context close.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => setShowIngredientForm((prev) => !prev)}
              className="rounded-lg bg-[#ef4f45] px-6 py-2 text-sm font-semibold text-white shadow hover:bg-[#ff6a56]"
            >
              {showIngredientForm ? "Close Ingredient Form" : "Add Ingredient"}
            </button>
            <button
              onClick={fetchData}
              className="rounded-lg bg-slate-700 px-6 py-2 text-sm font-semibold text-white hover:bg-slate-600"
            >
              Refresh
            </button>
          </div>
        </div>

        <div className="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Total Ingredients</p>
            <p className="text-3xl font-bold text-sky-300">{stats?.total_ingredients || 0}</p>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Low Stock Alerts</p>
            <p className="text-3xl font-bold text-rose-300">{alerts.length}</p>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Out of Stock</p>
            <p className="text-3xl font-bold text-amber-300">{stats?.out_of_stock_count || 0}</p>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Inventory Value</p>
            <p className="text-3xl font-bold text-emerald-300">
              {formatCurrency(stats?.total_inventory_value || 0)}
            </p>
          </div>
        </div>

        <div className="mb-6 flex gap-4 overflow-x-auto border-b border-slate-700">
          {[
            { key: "ingredients", label: "Ingredients" },
            { key: "alerts", label: "Alerts & Adjustments" },
            { key: "suppliers", label: "Suppliers" },
            { key: "stats", label: "Stats" }
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap transition ${
                activeTab === tab.key
                  ? "bg-slate-800 text-white"
                  : "bg-slate-900/40 text-slate-300 hover:bg-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading && (
          <div className="py-12 text-center">
            <span className="text-slate-300">Loading inventory data...</span>
          </div>
        )}

        {!loading && activeTab === "ingredients" && (
          <>
            {showIngredientForm && (
              <div className="mb-6 rounded-xl border border-slate-700 bg-[#121720] p-6 shadow-sm">
                <h2 className="mb-4 text-xl font-bold text-white">Add Ingredient</h2>
                <form onSubmit={handleAddIngredient} className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[
                    ["name", "Name", "text"],
                    ["category", "Category", "text"],
                    ["unit", "Unit", "text"],
                    ["current_stock", "Current Stock", "number"],
                    ["min_stock_level", "Minimum Stock", "number"],
                    ["reorder_quantity", "Reorder Quantity", "number"],
                    ["cost_per_unit", "Cost per Unit", "number"]
                  ].map(([field, label, type]) => (
                    <input
                      key={field}
                      type={type}
                      step={type === "number" ? "0.01" : undefined}
                      placeholder={label}
                      value={ingredientForm[field]}
                      onChange={(event) =>
                        setIngredientForm((prev) => ({
                          ...prev,
                          [field]: type === "number" ? Number(event.target.value) : event.target.value
                        }))
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                      required
                    />
                  ))}
                  <select
                    value={ingredientForm.supplier_id}
                    onChange={(event) =>
                      setIngredientForm((prev) => ({
                        ...prev,
                        supplier_id: event.target.value
                      }))
                    }
                    className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  >
                    <option value="">Select Supplier</option>
                    {suppliers.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="col-span-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                  >
                    Save Ingredient
                  </button>
                </form>
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-slate-700 bg-[#121720] shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px]">
                  <thead className="border-b border-slate-700 bg-slate-800">
                    <tr>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Ingredient</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Category</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Stock</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Status</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Supplier</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Value</th>
                      <th className="px-4 py-3 text-center font-medium text-slate-300">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ingredients.map((ingredient) => {
                      const lowStock = lowStockNames.has(ingredient.name) || ingredient.stock_status === "LOW";

                      return (
                        <tr key={ingredient.id} className="border-b border-slate-700 hover:bg-slate-900/60">
                          <td className="px-4 py-3 text-slate-100">
                            <p className="font-medium">{ingredient.name}</p>
                            <p className="text-xs text-slate-400">
                              Reorder at {ingredient.min_stock_level} {ingredient.unit}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-slate-200">{ingredient.category}</td>
                          <td className="px-4 py-3 text-slate-200">
                            {ingredient.current_stock} {ingredient.unit}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                lowStock
                                  ? "bg-rose-600/20 text-rose-200"
                                  : "bg-emerald-600/20 text-emerald-200"
                              }`}
                            >
                              {lowStock ? "Low Stock" : "Healthy"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-200">{ingredient.supplier_name || "-"}</td>
                          <td className="px-4 py-3 text-slate-200">
                            {formatCurrency(ingredient.total_value || 0)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              onClick={() => handleDeleteIngredient(ingredient.id)}
                              className="rounded-lg bg-rose-600 px-3 py-1 text-sm font-semibold text-white hover:bg-rose-500"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {!loading && activeTab === "alerts" && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.1fr_0.9fr]">
            <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
              <h2 className="mb-4 text-xl font-bold text-white">Low Stock Alerts</h2>
              <div className="space-y-3">
                {alerts.length === 0 && <p className="text-sm text-slate-400">No active low-stock alerts.</p>}
                {alerts.map((alert) => (
                  <div key={alert.id} className="rounded-lg border border-rose-700/50 bg-rose-950/20 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-white">{alert.ingredient_name}</p>
                        <p className="mt-1 text-sm text-rose-100">
                          Stock {alert.current_stock} {alert.unit} / Minimum {alert.min_stock_level} {alert.unit}
                        </p>
                      </div>
                      <span className="rounded-full bg-rose-600/20 px-3 py-1 text-xs font-semibold text-rose-200">
                        Active
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-slate-300">
                      Supplier: {alert.supplier_name || "Not assigned"}
                      {alert.supplier_phone ? ` | ${alert.supplier_phone}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
                <h2 className="mb-4 text-xl font-bold text-white">Stock Adjustment</h2>
                <form onSubmit={handleAdjustStock} className="space-y-4">
                  <select
                    value={adjustmentForm.ingredient_id}
                    onChange={(event) =>
                      setAdjustmentForm((prev) => ({ ...prev, ingredient_id: event.target.value }))
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                    required
                  >
                    <option value="">Select ingredient</option>
                    {ingredients.map((ingredient) => (
                      <option key={ingredient.id} value={ingredient.id}>
                        {ingredient.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={adjustmentForm.adjustment_type}
                    onChange={(event) =>
                      setAdjustmentForm((prev) => ({
                        ...prev,
                        adjustment_type: event.target.value
                      }))
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  >
                    <option value="purchase">Purchase</option>
                    <option value="usage">Usage</option>
                    <option value="wastage">Wastage</option>
                    <option value="correction">Correction</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Quantity change (negative for usage/wastage)"
                    value={adjustmentForm.quantity_change}
                    onChange={(event) =>
                      setAdjustmentForm((prev) => ({
                        ...prev,
                        quantity_change: event.target.value
                      }))
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                    required
                  />
                  <textarea
                    rows="3"
                    placeholder="Reason or note"
                    value={adjustmentForm.reason}
                    onChange={(event) =>
                      setAdjustmentForm((prev) => ({ ...prev, reason: event.target.value }))
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                  >
                    Record Adjustment
                  </button>
                </form>
              </div>

              <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
                <h2 className="mb-4 text-xl font-bold text-white">Recent Adjustments</h2>
                <div className="space-y-3">
                  {history.length === 0 && <p className="text-sm text-slate-400">No stock movement recorded yet.</p>}
                  {history.map((entry) => (
                    <div key={entry.id} className="rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-sm">
                      <p className="font-semibold text-white">{entry.ingredient_name}</p>
                      <p className="mt-1 text-slate-300">
                        {entry.adjustment_type} {entry.quantity_change > 0 ? "+" : ""}
                        {entry.quantity_change} {entry.unit}
                      </p>
                      <p className="mt-1 text-slate-400">
                        {entry.adjusted_by_name} | {new Date(entry.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {!loading && activeTab === "suppliers" && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {suppliers.map((supplier) => (
              <div key={supplier.id} className="rounded-xl border border-slate-700 bg-[#121720] p-6 shadow-sm">
                <h3 className="mb-2 text-lg font-bold text-white">{supplier.name}</h3>
                <p className="mb-2 text-sm text-slate-300">Contact: {supplier.contact_person || "-"}</p>
                <p className="mb-2 text-sm text-slate-300">Email: {supplier.email || "-"}</p>
                <p className="mb-2 text-sm text-slate-300">Phone: {supplier.phone || "-"}</p>
                <p className="text-sm text-slate-300">Ingredients: {supplier.total_ingredients}</p>
                {supplier.low_stock_count > 0 && (
                  <p className="mt-2 text-sm font-medium text-rose-300">
                    {supplier.low_stock_count} items are low in stock
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {!loading && activeTab === "stats" && stats && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
                <p className="text-sm font-medium text-slate-300">Suppliers</p>
                <p className="text-3xl font-bold text-violet-300">{stats.suppliers_count}</p>
              </div>
              <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
                <p className="text-sm font-medium text-slate-300">Low Stock Items</p>
                <p className="text-3xl font-bold text-rose-300">{stats.low_stock_count}</p>
              </div>
              <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
                <p className="text-sm font-medium text-slate-300">Out of Stock</p>
                <p className="text-3xl font-bold text-amber-300">{stats.out_of_stock_count}</p>
              </div>
              <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
                <p className="text-sm font-medium text-slate-300">Inventory Value</p>
                <p className="text-3xl font-bold text-emerald-300">
                  {formatCurrency(stats.total_inventory_value)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
                <h2 className="mb-4 text-xl font-bold text-white">Ingredients To Reorder</h2>
                <div className="space-y-3">
                  {(stats.low_stock_ingredients || []).map((item) => (
                    <div key={item.id} className="rounded-lg border border-amber-700/40 bg-amber-950/10 p-3">
                      <p className="font-semibold text-white">{item.name}</p>
                      <p className="mt-1 text-sm text-slate-300">
                        {item.current_stock} {item.unit} left | Minimum {item.min_stock_level} {item.unit}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
                <h2 className="mb-4 text-xl font-bold text-white">Latest Stock Movement</h2>
                <div className="space-y-3">
                  {(stats.recent_adjustments || []).map((entry) => (
                    <div key={entry.id} className="rounded-lg border border-slate-700 bg-slate-900/60 p-3">
                      <p className="font-semibold text-white">{entry.ingredient_name}</p>
                      <p className="mt-1 text-sm text-slate-300">
                        {entry.adjustment_type} {entry.quantity_change > 0 ? "+" : ""}
                        {entry.quantity_change}
                      </p>
                      <p className="mt-1 text-sm text-slate-400">{entry.adjusted_by_name}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </ManagerShell>
  );
}
