import { useEffect, useMemo, useState } from "react";
import ManagerShell from "../../components/ManagerShell";
import {
  assignWaiterToTable,
  getManagerOrders,
  getStaff,
  getTableAvailability,
  markTableCleaned
} from "../../api/endpoints";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../hooks/useSocket";

const STATUS_STYLES = {
  occupied: "border-rose-500/40 bg-rose-500/10 text-rose-100",
  dirty: "border-amber-500/40 bg-amber-500/10 text-amber-100",
  empty: "border-emerald-500/40 bg-emerald-500/10 text-emerald-100",
  reserved: "border-sky-500/40 bg-sky-500/10 text-sky-100",
  unavailable: "border-slate-600/60 bg-slate-700/30 text-slate-100"
};

const TableManagementPage = () => {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tables, setTables] = useState([]);
  const [orders, setOrders] = useState([]);
  const [staff, setStaff] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [cleaningTable, setCleaningTable] = useState(null);
  const [assigningTable, setAssigningTable] = useState(null);
  const [waiterDrafts, setWaiterDrafts] = useState({});

  const loadData = async () => {
    setLoading(true);
    setError("");

    try {
      const [tableRes, orderRes, staffRes] = await Promise.all([
        getTableAvailability(),
        getManagerOrders(),
        getStaff()
      ]);

      const tableRows = Array.isArray(tableRes.data?.tables)
        ? tableRes.data.tables
        : Array.from({ length: Number(tableRes.data?.totalTables || 0) }, (_, index) => {
            const tableNumber = index + 1;
            const occupied = Array.isArray(tableRes.data?.occupiedTableNumbers)
              ? tableRes.data.occupiedTableNumbers.includes(tableNumber)
              : false;
            return {
              tableNumber,
              status: occupied ? "occupied" : "empty"
            };
          });

      setTables(tableRows);
      setOrders(Array.isArray(orderRes.data) ? orderRes.data : []);
      setStaff(Array.isArray(staffRes.data) ? staffRes.data : []);
      setWaiterDrafts(
        Object.fromEntries(
          tableRows.map((table) => [
            String(table.tableNumber),
            table.assignedWaiterStaffId ? String(table.assignedWaiterStaffId) : ""
          ])
        )
      );
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to load table operations.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useSocket(token, {
    "order:created": loadData,
    "order:updated": loadData,
    "payment:paid": loadData,
    "table:cleaned": loadData,
    "table:freed": loadData,
    "table:updated": loadData
  });

  const tableInsights = useMemo(() => {
    const orderMap = new Map();

    orders.forEach((order) => {
      const tableNumber = Number(order.tableNumber);
      if (!Number.isInteger(tableNumber)) return;

      const existing = orderMap.get(tableNumber) || {
        activeOrders: 0,
        unpaidOrders: 0,
        latestOrder: null,
        customerNames: new Set()
      };

      if (["pending", "preparing", "ready", "served"].includes(order.status)) {
        existing.activeOrders += 1;
      }
      if (order.paymentStatus === "unpaid") {
        existing.unpaidOrders += 1;
      }
      existing.customerNames.add(order.customerName || "Guest");

      const latestTime = existing.latestOrder?.createdAt
        ? new Date(existing.latestOrder.createdAt).getTime()
        : 0;
      const currentTime = order.createdAt ? new Date(order.createdAt).getTime() : 0;
      if (!existing.latestOrder || currentTime >= latestTime) {
        existing.latestOrder = order;
      }

      orderMap.set(tableNumber, existing);
    });

    return orderMap;
  }, [orders]);

  const visibleTables = useMemo(() => {
    if (statusFilter === "all") return tables;
    return tables.filter((table) => table.status === statusFilter);
  }, [statusFilter, tables]);

  const counts = useMemo(
    () =>
      tables.reduce(
        (acc, table) => {
          acc.total += 1;
          acc[table.status] = (acc[table.status] || 0) + 1;
          return acc;
        },
        { total: 0, occupied: 0, dirty: 0, empty: 0 }
      ),
    [tables]
  );

  const handleMarkCleaned = async (tableNumber) => {
    setCleaningTable(tableNumber);
    setError("");
    setNotice("");
    try {
      const { data } = await markTableCleaned(tableNumber);
      setNotice(data?.message || `Table ${tableNumber} marked as cleaned.`);
      await loadData();
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          `Unable to mark table ${tableNumber} as cleaned.`
      );
    } finally {
      setCleaningTable(null);
    }
  };

  const waiterOptions = useMemo(() => {
    const activeStaff = staff.filter((member) => member.status === "active");
    const prioritized = [...activeStaff].sort((a, b) => {
      const aIsWaiter = /(waiter|steward|service)/i.test(`${a.position} ${a.department}`);
      const bIsWaiter = /(waiter|steward|service)/i.test(`${b.position} ${b.department}`);
      if (aIsWaiter === bIsWaiter) return String(a.user_name || "").localeCompare(String(b.user_name || ""));
      return aIsWaiter ? -1 : 1;
    });
    return prioritized;
  }, [staff]);

  const handleWaiterAssignment = async (tableNumber) => {
    setAssigningTable(tableNumber);
    setError("");
    setNotice("");

    try {
      const staffId = waiterDrafts[String(tableNumber)] || null;
      const { data } = await assignWaiterToTable(
        tableNumber,
        staffId ? Number(staffId) : null
      );
      setNotice(data?.message || `Waiter assignment updated for table ${tableNumber}.`);
      await loadData();
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          `Unable to update waiter assignment for table ${tableNumber}.`
      );
    } finally {
      setAssigningTable(null);
    }
  };

  return (
    <ManagerShell title="Table Management">
      {error && (
        <div className="mb-4 rounded-lg border border-red-600 bg-red-600/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-600 bg-emerald-600/10 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white">Table Operations</h1>
            <p className="mt-1 text-sm text-slate-300">
              Track occupied, dirty, and ready tables with live order context.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {["all", "occupied", "dirty", "empty"].map((filter) => (
              <button
                key={filter}
                onClick={() => setStatusFilter(filter)}
                className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                  statusFilter === filter
                    ? "bg-[#ef4f45] text-white"
                    : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                {filter === "all" ? "All Tables" : filter[0].toUpperCase() + filter.slice(1)}
              </button>
            ))}
            <button
              onClick={loadData}
              className="rounded-lg bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-600"
            >
              Refresh
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Total Tables</p>
            <p className="mt-2 text-3xl font-bold text-white">{counts.total}</p>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Occupied</p>
            <p className="mt-2 text-3xl font-bold text-rose-300">{counts.occupied}</p>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Dirty / Need Reset</p>
            <p className="mt-2 text-3xl font-bold text-amber-300">{counts.dirty}</p>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Ready to Seat</p>
            <p className="mt-2 text-3xl font-bold text-emerald-300">{counts.empty}</p>
          </div>
        </div>

        {loading ? (
          <div className="mt-10 flex items-center justify-center">
            <div className="text-lg text-slate-200">Loading table status...</div>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleTables.map((table) => {
              const insight = tableInsights.get(Number(table.tableNumber));
              const currentStatus = table.status || "empty";
              const customerNames = insight ? Array.from(insight.customerNames).join(", ") : "No guest assigned";

              return (
                <div
                  key={table.tableNumber}
                  className={`rounded-xl border p-5 shadow-sm ${STATUS_STYLES[currentStatus] || STATUS_STYLES.empty}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-semibold text-white">Table {table.tableNumber}</p>
                      <p className="mt-1 text-sm text-slate-200">
                        {currentStatus === "occupied"
                          ? customerNames
                          : currentStatus === "dirty"
                            ? "Awaiting cleaning confirmation"
                            : "Ready for next guests"}
                      </p>
                    </div>
                    <span className="rounded-full bg-black/20 px-3 py-1 text-xs font-semibold uppercase tracking-wide">
                      {currentStatus}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm text-slate-100">
                    <div className="rounded-lg bg-black/20 px-3 py-2">
                      <p className="text-xs uppercase tracking-wide text-slate-300">Active Orders</p>
                      <p className="mt-1 text-lg font-bold">{insight?.activeOrders || 0}</p>
                    </div>
                    <div className="rounded-lg bg-black/20 px-3 py-2">
                      <p className="text-xs uppercase tracking-wide text-slate-300">Unpaid</p>
                      <p className="mt-1 text-lg font-bold">{insight?.unpaidOrders || 0}</p>
                    </div>
                  </div>

                  {insight?.latestOrder && (
                    <div className="mt-4 rounded-lg bg-black/20 px-3 py-3 text-sm text-slate-100">
                      <p className="font-semibold">Latest Order #{insight.latestOrder.id}</p>
                      <p className="mt-1 text-slate-300">
                        Status: {insight.latestOrder.status} | Payment: {insight.latestOrder.paymentStatus}
                      </p>
                    </div>
                  )}

                  <div className="mt-4 rounded-lg bg-black/20 p-3 text-sm text-slate-100">
                    <p className="text-xs uppercase tracking-wide text-slate-300">Assigned Waiter</p>
                    <p className="mt-1 font-semibold">
                      {table.assignedWaiterName || "Not assigned"}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <select
                        value={waiterDrafts[String(table.tableNumber)] ?? ""}
                        onChange={(event) =>
                          setWaiterDrafts((prev) => ({
                            ...prev,
                            [String(table.tableNumber)]: event.target.value
                          }))
                        }
                        className="min-w-[220px] rounded-lg border border-slate-500 bg-[#111827] px-3 py-2 text-sm text-slate-100"
                      >
                        <option value="">Unassigned</option>
                        {waiterOptions.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.user_name} - {member.position}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => handleWaiterAssignment(table.tableNumber)}
                        disabled={assigningTable === table.tableNumber}
                        className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {assigningTable === table.tableNumber ? "Saving..." : "Assign Waiter"}
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      onClick={() => handleMarkCleaned(table.tableNumber)}
                      disabled={currentStatus !== "dirty" || cleaningTable === table.tableNumber}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {cleaningTable === table.tableNumber ? "Saving..." : "Mark Cleaned"}
                    </button>
                    <button
                      onClick={loadData}
                      className="rounded-lg border border-slate-500 px-4 py-2 text-sm font-semibold text-slate-100"
                    >
                      Sync Status
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ManagerShell>
  );
};

export default TableManagementPage;
