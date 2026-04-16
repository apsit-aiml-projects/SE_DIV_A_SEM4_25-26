import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const DashboardShell = ({ title, children }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const handleNavigation = (path) => {
    navigate(path);
  };

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="border-b bg-white">
        <div className="mx-auto max-w-7xl px-6 py-4">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-xl font-bold text-slate-800">{title}</h1>
              <p className="text-sm text-slate-500">
                {user?.name} ({user?.role})
              </p>
            </div>
            <button
              onClick={handleLogout}
              className="rounded bg-slate-800 px-4 py-2 text-sm font-semibold text-white"
            >
              Logout
            </button>
          </div>
          
          {/* Manager Navigation Links */}
          {user?.role === 'manager' && (
            <div className="flex gap-2 flex-wrap border-t pt-4">
              <button
                onClick={() => handleNavigation('/manager')}
                className="px-3 py-2 rounded text-sm font-medium bg-blue-50 text-blue-700 hover:bg-blue-100"
              >
                Dashboard
              </button>
              <button
                onClick={() => handleNavigation('/manager/inventory')}
                className="px-3 py-2 rounded text-sm font-medium bg-blue-50 text-blue-700 hover:bg-blue-100"
              >
                Inventory
              </button>
              <button
                onClick={() => handleNavigation('/manager/staff')}
                className="px-3 py-2 rounded text-sm font-medium bg-blue-50 text-blue-700 hover:bg-blue-100"
              >
                Staff Management
              </button>
              <button
                onClick={() => handleNavigation('/manager/tables')}
                className="px-3 py-2 rounded text-sm font-medium bg-blue-50 text-blue-700 hover:bg-blue-100"
              >
                Table Management
              </button>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-6">{children}</main>
    </div>
  );
};

export default DashboardShell;
