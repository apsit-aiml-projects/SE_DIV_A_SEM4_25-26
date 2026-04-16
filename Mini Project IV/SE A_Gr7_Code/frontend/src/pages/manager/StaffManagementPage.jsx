import { useEffect, useState } from "react";
import ManagerShell from "../../components/ManagerShell";
import {
  addStaff,
  checkIn,
  checkOut,
  deleteStaff,
  getAttendance,
  getShifts,
  getStaff,
  getStaffStats,
  scheduleShift,
  updateStaff
} from "../../api/endpoints";

const todayDate = new Date().toISOString().split("T")[0];

const emptyStaffForm = {
  name: "",
  email: "",
  position: "",
  department: "",
  phone: "",
  address: "",
  date_of_joining: todayDate,
  salary: 0
};

const emptyShiftForm = {
  staff_id: "",
  shift_date: todayDate,
  start_time: "09:00",
  end_time: "17:00",
  notes: ""
};

const emptyEditForm = {
  id: "",
  name: "",
  email: "",
  position: "",
  department: "",
  phone: "",
  address: "",
  salary: 0,
  status: "active"
};

export default function StaffManagementPage() {
  const [activeTab, setActiveTab] = useState("staff");
  const [staff, setStaff] = useState([]);
  const [stats, setStats] = useState(null);
  const [shifts, setShifts] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [showShiftForm, setShowShiftForm] = useState(false);
  const [staffForm, setStaffForm] = useState(emptyStaffForm);
  const [shiftForm, setShiftForm] = useState(emptyShiftForm);
  const [editingStaff, setEditingStaff] = useState(null);
  const [editForm, setEditForm] = useState(emptyEditForm);
  const [latestStaffCredentials, setLatestStaffCredentials] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const fetchData = async () => {
    setLoading(true);
    setError("");

    try {
      const [staffRes, statsRes, shiftsRes, attendanceRes] = await Promise.all([
        getStaff(),
        getStaffStats(),
        getShifts({ limit: 12 }),
        getAttendance({ limit: 12 })
      ]);

      setStaff(staffRes.data || []);
      setStats(statsRes.data || null);
      setShifts(shiftsRes.data?.shifts || []);
      setAttendance(attendanceRes.data?.attendance || []);
    } catch (loadError) {
      setError(loadError?.response?.data?.message || "Unable to load staff operations.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleAddStaff = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setLatestStaffCredentials(null);

    try {
      const response = await addStaff({
        ...staffForm,
        salary: Number(staffForm.salary)
      });
      setStaffForm(emptyStaffForm);
      setShowStaffForm(false);
      setMessage("Staff member added successfully.");
      if (response?.data?.temporaryPassword) {
        setLatestStaffCredentials({
          name: response.data.user_name || staffForm.name,
          email: response.data.email || staffForm.email,
          temporaryPassword: response.data.temporaryPassword
        });
      }
      await fetchData();
    } catch (submitError) {
      setError(submitError?.response?.data?.message || "Unable to add staff member.");
    }
  };

  const handleScheduleShift = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      await scheduleShift({
        ...shiftForm,
        staff_id: Number(shiftForm.staff_id)
      });
      setShiftForm(emptyShiftForm);
      setShowShiftForm(false);
      setMessage("Shift scheduled successfully.");
      await fetchData();
    } catch (submitError) {
      setError(submitError?.response?.data?.message || "Unable to schedule shift.");
    }
  };

  const handleCheckIn = async (staffId) => {
    setError("");
    setMessage("");

    try {
      await checkIn({ staff_id: staffId });
      setMessage("Check-in recorded.");
      await fetchData();
    } catch (submitError) {
      setError(submitError?.response?.data?.message || "Unable to check in staff member.");
    }
  };

  const handleCheckOut = async (staffId) => {
    setError("");
    setMessage("");

    try {
      await checkOut({ staff_id: staffId });
      setMessage("Check-out recorded.");
      await fetchData();
    } catch (submitError) {
      setError(submitError?.response?.data?.message || "Unable to check out staff member.");
    }
  };

  const handleDeactivate = async (staffId) => {
    if (!window.confirm("Mark this staff member as inactive?")) return;

    setError("");
    setMessage("");

    try {
      await deleteStaff(staffId);
      setMessage("Staff member marked as inactive.");
      await fetchData();
    } catch (submitError) {
      setError(submitError?.response?.data?.message || "Unable to update staff member.");
    }
  };

  const openEditForm = (member) => {
    setEditingStaff(member.id);
    setEditForm({
      id: member.id,
      name: member.user_name || "",
      email: member.email || "",
      position: member.position || "",
      department: member.department || "",
      phone: member.phone || "",
      address: member.address || "",
      salary: member.salary || 0,
      status: member.status || "active"
    });
    setError("");
    setMessage("");
  };

  const closeEditForm = () => {
    setEditingStaff(null);
    setEditForm(emptyEditForm);
  };

  const handleUpdateStaff = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      await updateStaff(editForm.id, {
        name: editForm.name,
        email: editForm.email,
        position: editForm.position,
        department: editForm.department,
        phone: editForm.phone,
        address: editForm.address,
        salary: Number(editForm.salary),
        status: editForm.status
      });
      setMessage("Staff member updated successfully.");
      closeEditForm();
      await fetchData();
    } catch (submitError) {
      setError(submitError?.response?.data?.message || "Unable to update staff member.");
    }
  };

  return (
    <ManagerShell title="Staff Management">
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
        {latestStaffCredentials && (
          <div className="mb-4 rounded-lg border border-sky-600 bg-sky-600/10 px-4 py-3 text-sm text-sky-100">
            Staff login created for {latestStaffCredentials.name}. Email: {latestStaffCredentials.email} | Temporary password: {latestStaffCredentials.temporaryPassword}
          </div>
        )}

        <div className="mb-8 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white">Staff Operations</h1>
            <p className="mt-1 text-sm text-slate-300">
              Manage team records, plan shifts, and record attendance from one place.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => setShowStaffForm((prev) => !prev)}
              className="rounded-lg bg-[#ef4f45] px-6 py-2 text-sm font-semibold text-white shadow hover:bg-[#ff6a56]"
            >
              {showStaffForm ? "Close Staff Form" : "Add Staff"}
            </button>
            <button
              onClick={() => setShowShiftForm((prev) => !prev)}
              className="rounded-lg bg-sky-600 px-6 py-2 text-sm font-semibold text-white hover:bg-sky-500"
            >
              {showShiftForm ? "Close Shift Form" : "Schedule Shift"}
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
            <p className="text-sm font-medium text-slate-300">Total Staff</p>
            <p className="text-3xl font-bold text-violet-300">{stats?.total_staff || 0}</p>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Active Staff</p>
            <p className="text-3xl font-bold text-emerald-300">{stats?.active_staff || 0}</p>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Present Today</p>
            <p className="text-3xl font-bold text-sky-300">{stats?.today_present || 0}</p>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
            <p className="text-sm font-medium text-slate-300">Absent Today</p>
            <p className="text-3xl font-bold text-rose-300">{stats?.today_absent || 0}</p>
          </div>
        </div>

        <div className="mb-6 flex gap-4 overflow-x-auto border-b border-slate-700">
          {[
            { key: "staff", label: "Staff Directory" },
            { key: "shifts", label: "Shift Scheduling" },
            { key: "attendance", label: "Attendance" },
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
            <span className="text-slate-300">Loading staff data...</span>
          </div>
        )}

        {!loading && showStaffForm && (
          <div className="mb-6 rounded-xl border border-slate-700 bg-[#121720] p-6 shadow-sm">
            <h2 className="mb-4 text-xl font-bold text-white">Add Staff Member</h2>
            <p className="mb-4 text-sm text-slate-300">
              This form creates the linked internal user automatically, so you do not need to enter a User ID first.
            </p>
            <form onSubmit={handleAddStaff} className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[
                ["name", "Full Name", "text"],
                ["email", "Email", "email"],
                ["position", "Position", "text"],
                ["department", "Department", "text"],
                ["phone", "Phone", "text"],
                ["address", "Address", "text"],
                ["date_of_joining", "Date of Joining", "date"],
                ["salary", "Salary", "number"]
              ].map(([field, label, type]) => (
                <input
                  key={field}
                  type={type}
                  placeholder={label}
                  value={staffForm[field]}
                  onChange={(event) =>
                    setStaffForm((prev) => ({
                      ...prev,
                      [field]: type === "number" ? event.target.value : event.target.value
                    }))
                  }
                  className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  required={["name", "email", "position", "department", "date_of_joining", "salary"].includes(field)}
                />
              ))}
              <button
                type="submit"
                className="col-span-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Save Staff Member
              </button>
            </form>
          </div>
        )}

        {!loading && showShiftForm && (
          <div className="mb-6 rounded-xl border border-slate-700 bg-[#121720] p-6 shadow-sm">
            <h2 className="mb-4 text-xl font-bold text-white">Schedule Shift</h2>
            <form onSubmit={handleScheduleShift} className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <select
                value={shiftForm.staff_id}
                onChange={(event) =>
                  setShiftForm((prev) => ({ ...prev, staff_id: event.target.value }))
                }
                className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                required
              >
                <option value="">Select staff member</option>
                {staff.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.user_name} - {member.position}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={shiftForm.shift_date}
                onChange={(event) =>
                  setShiftForm((prev) => ({ ...prev, shift_date: event.target.value }))
                }
                className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                required
              />
              <input
                type="time"
                value={shiftForm.start_time}
                onChange={(event) =>
                  setShiftForm((prev) => ({ ...prev, start_time: event.target.value }))
                }
                className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                required
              />
              <input
                type="time"
                value={shiftForm.end_time}
                onChange={(event) =>
                  setShiftForm((prev) => ({ ...prev, end_time: event.target.value }))
                }
                className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                required
              />
              <textarea
                rows="3"
                placeholder="Notes"
                value={shiftForm.notes}
                onChange={(event) =>
                  setShiftForm((prev) => ({ ...prev, notes: event.target.value }))
                }
                className="col-span-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
              <button
                type="submit"
                className="col-span-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Save Shift
              </button>
            </form>
          </div>
        )}

        {!loading && activeTab === "staff" && (
          <div className="space-y-6">
            {editingStaff && (
              <div className="rounded-xl border border-slate-700 bg-[#121720] p-6 shadow-sm">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="text-xl font-bold text-white">Edit Staff Member</h2>
                  <button
                    onClick={closeEditForm}
                    className="rounded-lg border border-slate-600 px-3 py-2 text-sm font-semibold text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
                <form onSubmit={handleUpdateStaff} className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[
                    ["name", "Full Name", "text"],
                    ["email", "Email", "email"],
                    ["position", "Position", "text"],
                    ["department", "Department", "text"],
                    ["phone", "Phone", "text"],
                    ["address", "Address", "text"],
                    ["salary", "Salary", "number"]
                  ].map(([field, label, type]) => (
                    <input
                      key={field}
                      type={type}
                      placeholder={label}
                      value={editForm[field]}
                      onChange={(event) =>
                        setEditForm((prev) => ({
                          ...prev,
                          [field]: event.target.value
                        }))
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                      required
                    />
                  ))}
                  <select
                    value={editForm.status}
                    onChange={(event) =>
                      setEditForm((prev) => ({ ...prev, status: event.target.value }))
                    }
                    className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="on_leave">On Leave</option>
                  </select>
                  <button
                    type="submit"
                    className="col-span-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                  >
                    Save Changes
                  </button>
                </form>
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-slate-700 bg-[#121720] shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px]">
                  <thead className="border-b border-slate-700 bg-slate-800">
                    <tr>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Name</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Position</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Department</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Status</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Attendance</th>
                      <th className="px-4 py-3 text-left font-medium text-slate-300">Salary</th>
                      <th className="px-4 py-3 text-center font-medium text-slate-300">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staff.map((member) => (
                      <tr key={member.id} className="border-b border-slate-700 hover:bg-slate-900/60">
                        <td className="px-4 py-3 text-slate-100">
                          <p className="font-medium">{member.user_name}</p>
                          <p className="text-xs text-slate-400">{member.email}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-200">{member.position}</td>
                        <td className="px-4 py-3 text-slate-200">{member.department}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                              member.status === "active"
                                ? "bg-emerald-600/20 text-emerald-200"
                                : "bg-rose-600/20 text-rose-200"
                            }`}
                          >
                            {member.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-200">
                          Present {member.days_present || 0} | Late {member.days_late || 0}
                        </td>
                        <td className="px-4 py-3 text-slate-200">
                          Rs. {Number(member.salary || 0).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex flex-wrap justify-center gap-2">
                            <button
                              onClick={() => openEditForm(member)}
                              className="rounded-lg bg-violet-600 px-3 py-1 text-sm font-semibold text-white hover:bg-violet-500"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleCheckIn(member.id)}
                              className="rounded-lg bg-sky-600 px-3 py-1 text-sm font-semibold text-white hover:bg-sky-500"
                            >
                              Check In
                            </button>
                            <button
                              onClick={() => handleCheckOut(member.id)}
                              className="rounded-lg bg-amber-600 px-3 py-1 text-sm font-semibold text-white hover:bg-amber-500"
                            >
                              Check Out
                            </button>
                            <button
                              onClick={() => handleDeactivate(member.id)}
                              className="rounded-lg bg-rose-600 px-3 py-1 text-sm font-semibold text-white hover:bg-rose-500"
                            >
                              Deactivate
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {!loading && activeTab === "shifts" && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
              <h2 className="mb-4 text-xl font-bold text-white">Upcoming Shifts</h2>
              <div className="space-y-3">
                {shifts.length === 0 && <p className="text-sm text-slate-400">No shifts scheduled yet.</p>}
                {shifts.map((shift) => (
                  <div key={shift.id} className="rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                    <p className="font-semibold text-white">{shift.staff_name}</p>
                    <p className="mt-1 text-sm text-slate-300">
                      {shift.shift_date} | {shift.start_time} - {shift.end_time}
                    </p>
                    <p className="mt-1 text-sm text-slate-400">
                      {shift.position} | {shift.department}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
              <h2 className="mb-4 text-xl font-bold text-white">Shift Snapshot</h2>
              <div className="space-y-3">
                {(stats?.upcoming_shifts || []).map((shift) => (
                  <div key={`${shift.id}-${shift.shift_date}`} className="rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                    <p className="font-semibold text-white">{shift.staff_name}</p>
                    <p className="mt-1 text-sm text-slate-300">
                      {shift.shift_date} | {shift.start_time} - {shift.end_time}
                    </p>
                    <p className="mt-1 text-sm text-slate-400">{shift.position}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {!loading && activeTab === "attendance" && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
              <h2 className="mb-4 text-xl font-bold text-white">Recent Attendance</h2>
              <div className="space-y-3">
                {attendance.length === 0 && <p className="text-sm text-slate-400">No attendance records yet.</p>}
                {attendance.map((entry) => (
                  <div key={entry.id} className="rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                    <p className="font-semibold text-white">{entry.staff_name}</p>
                    <p className="mt-1 text-sm text-slate-300">
                      Check in: {entry.check_in_time ? new Date(entry.check_in_time).toLocaleString() : "-"}
                    </p>
                    <p className="mt-1 text-sm text-slate-300">
                      Check out: {entry.check_out_time ? new Date(entry.check_out_time).toLocaleString() : "Still active"}
                    </p>
                    <p className="mt-1 text-sm text-slate-400">
                      Hours worked: {entry.hours_worked || 0}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
              <h2 className="mb-4 text-xl font-bold text-white">Today's Team Status</h2>
              <div className="space-y-3">
                {staff.map((member) => (
                  <div key={`attendance-${member.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                    <div>
                      <p className="font-semibold text-white">{member.user_name}</p>
                      <p className="mt-1 text-sm text-slate-400">{member.position}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleCheckIn(member.id)}
                        className="rounded-lg bg-sky-600 px-3 py-1 text-sm font-semibold text-white hover:bg-sky-500"
                      >
                        Check In
                      </button>
                      <button
                        onClick={() => handleCheckOut(member.id)}
                        className="rounded-lg bg-amber-600 px-3 py-1 text-sm font-semibold text-white hover:bg-amber-500"
                      >
                        Check Out
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {!loading && activeTab === "stats" && stats && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
              <h2 className="mb-4 text-xl font-bold text-white">Department Coverage</h2>
              <div className="space-y-3">
                {(stats.departments || []).map((department) => (
                  <div key={department.department} className="rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                    <p className="font-semibold text-white">{department.department}</p>
                    <p className="mt-1 text-sm text-slate-300">{department.count} active team members</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-700 bg-[#121720] p-6">
              <h2 className="mb-4 text-xl font-bold text-white">Team Summary</h2>
              <div className="space-y-3 text-sm text-slate-200">
                <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                  On leave: {stats.on_leave_staff || 0}
                </div>
                <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                  Average salary: Rs. {Math.round(stats.average_salary || 0).toLocaleString()}
                </div>
                <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                  Upcoming shifts: {(stats.upcoming_shifts || []).length}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </ManagerShell>
  );
}
