import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const navItems = [
  { label: "Dashboard", path: "/manager" },
  { label: "Inventory", path: "/manager/inventory" },
  { label: "Staff Management", path: "/manager/staff" },
  { label: "Tables", path: "/manager/tables" }
];

const ManagerShell = ({ title, children }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const signOut = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100">
      <header className="border-b border-slate-800/80 bg-[#0b0d12]/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#ef4f45] text-sm font-black">
              SG
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Spicy Garden</h1>
              <p className="text-xs uppercase tracking-[0.2em] text-slate-400">{title}</p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <span className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold sm:w-auto">
              {user?.name}
            </span>
            <button
              onClick={signOut}
              className="rounded-lg bg-[#ef4f45] px-4 py-2 text-sm font-semibold"
            >
              Logout
            </button>
          </div>
        </div>

        <div className="border-t border-slate-800/80 bg-[#0b0d12]/50">
          <div className="mx-auto flex max-w-[1600px] gap-2 overflow-x-auto px-4 py-3 sm:px-6">
            {navItems.map((item) => (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className="whitespace-nowrap rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold transition hover:bg-slate-700"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
};

export default ManagerShell;
