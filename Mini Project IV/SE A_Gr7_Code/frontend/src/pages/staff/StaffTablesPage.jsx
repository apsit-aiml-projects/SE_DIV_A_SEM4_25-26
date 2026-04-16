import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getMyStaffTables } from "../../api/endpoints";
import { useAuth } from "../../context/AuthContext";
import { useLiveData } from "../../hooks/useLiveData";
import { useSocket } from "../../hooks/useSocket";

const badgeStyles = {
  occupied: "border-rose-500/40 bg-rose-500/10 text-rose-100",
  dirty: "border-amber-500/40 bg-amber-500/10 text-amber-100",
  empty: "border-emerald-500/40 bg-emerald-500/10 text-emerald-100",
  reserved: "border-sky-500/40 bg-sky-500/10 text-sky-100",
  unavailable: "border-slate-600/60 bg-slate-700/30 text-slate-100"
};

const StaffTablesPage = () => {
  const { token, user, logout } = useAuth();
  const navigate = useNavigate();
  const [staff, setStaff] = useState(null);
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAssignedTables = async () => {
    setError("");
    try {
      const { data } = await getMyStaffTables();
      setStaff(data?.staff || null);
      setTables(Array.isArray(data?.tables) ? data.tables : []);
    } catch (loadError) {
      setError(loadError?.response?.data?.message || "Unable to load assigned tables.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssignedTables();
  }, []);

  const { isConnected: isSocketConnected } = useSocket(token, {
    "table:updated": () => loadAssignedTables(),
    "order:created": () => loadAssignedTables(),
    "order:updated": () => loadAssignedTables(),
    "payment:paid": () => loadAssignedTables(),
    "table:freed": () => loadAssignedTables(),
    "table:cleaned": () => loadAssignedTables()
  });

  useLiveData(loadAssignedTables, {
    enabled: Boolean(token) && !isSocketConnected,
    intervalMs: 30000
  });

  const signOut = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const activeTableCount = useMemo(
    () => tables.filter((table) => ["occupied", "dirty"].includes(table.status)).length,
    [tables]
  );

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100">
      <header className="border-b border-slate-800/80 bg-[#0b0d12]/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#ef4f45] text-sm font-black">
              SG
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Spicy Garden</h1>
              <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Waiter Table View</p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <span className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold sm:w-auto">
              {user?.name}
            </span>
            <button
              onClick={loadAssignedTables}
              className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold text-slate-100"
            >
              Refresh
            </button>
            <button
              onClick={signOut}
              className="rounded-lg bg-[#ef4f45] px-4 py-2 text-sm font-semibold"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6">
        <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-3xl font-black sm:text-5xl">Assigned Tables</h2>
            <p className="mt-2 text-sm text-slate-300">
              {staff?.position || user?.staffPosition || "Staff"} • {staff?.department || user?.staffDepartment || "Service"}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-700 bg-[#121720] px-5 py-4">
              <p className="text-sm text-slate-400">Assigned Tables</p>
              <p className="mt-1 text-3xl font-black">{tables.length}</p>
            </div>
            <div className="rounded-xl border border-slate-700 bg-[#121720] px-5 py-4">
              <p className="text-sm text-slate-400">Active Tables</p>
              <p className="mt-1 text-3xl font-black text-rose-300">{activeTableCount}</p>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-600 bg-red-600/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6 text-slate-300">
            Loading assigned tables...
          </div>
        ) : tables.length === 0 ? (
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6 text-slate-300">
            No tables are currently assigned to you.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {tables.map((table) => (
              <article
                key={table.tableNumber}
                className={`rounded-2xl border p-5 ${badgeStyles[table.status] || badgeStyles.empty}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-2xl font-black">Table {table.tableNumber}</h3>
                    <p className="mt-1 text-sm text-slate-200">
                      {table.currentCustomerName || "No customer seated"}
                    </p>
                  </div>
                  <span className="rounded-full bg-black/20 px-3 py-1 text-xs font-semibold uppercase tracking-wide">
                    {table.status}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-black/20 px-3 py-2">
                    <p className="text-xs uppercase tracking-wide text-slate-300">Capacity</p>
                    <p className="mt-1 text-lg font-bold">{table.capacity || 4}</p>
                  </div>
                  <div className="rounded-lg bg-black/20 px-3 py-2">
                    <p className="text-xs uppercase tracking-wide text-slate-300">Active Orders</p>
                    <p className="mt-1 text-lg font-bold">{table.activeOrders || 0}</p>
                  </div>
                </div>

                <div className="mt-4 rounded-lg bg-black/20 px-3 py-3 text-sm text-slate-100">
                  <p className="text-xs uppercase tracking-wide text-slate-300">Order Status</p>
                  <p className="mt-1 font-semibold">
                    {table.activeOrderStatuses
                      ? String(table.activeOrderStatuses).split(",").join(" / ")
                      : "No active orders"}
                  </p>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default StaffTablesPage;
