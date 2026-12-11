import { useState, useEffect, useCallback } from "react";
import {
  Building2,
  Plus,
  Edit3,
  Power,
  Search,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import API from "../../api/axios";
import { useEscapeKey } from "../../hooks/useEscapeKey";

const EMPTY_DEPT = {
  name: "",
  code: "",
  description: "",
  responsibilities: "",
  mappedCategories: "",
  administrativeArea: "All Areas",
  slaHours: 72,
  assignedAuthorities: [],
};

function AdminDepartmentSection({ authorities = [], onDataChanged }) {
  const [departments, setDepartments] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState({ type: "", text: "" });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_DEPT);
  const [saving, setSaving] = useState(false);

  useEscapeKey(modalOpen, () => setModalOpen(false));

  const loadDepartments = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter === "active") params.isActive = "true";
      if (statusFilter === "inactive") params.isActive = "false";

      const res = await API.get("/admin/departments", { params });
      setDepartments(res.data.departments || []);
    } catch (err) {
      setNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to load departments.",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadDepartments();
    }, 0);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreateModal = () => {
    setNotice({ type: "", text: "" });
    setEditingId(null);
    setForm(EMPTY_DEPT);
    setModalOpen(true);
  };

  const openEditModal = (dept) => {
    setNotice({ type: "", text: "" });
    setEditingId(dept._id);
    setForm({
      name: dept.name || "",
      code: dept.code || "",
      description: dept.description || "",
      responsibilities: (dept.responsibilities || []).join(", "),
      mappedCategories: (dept.mappedCategories || []).join(", "),
      administrativeArea: dept.administrativeArea || "All Areas",
      slaHours: dept.slaHours || 72,
      assignedAuthorities: (dept.assignedAuthorities || []).map((a) => a._id || a),
    });
    setModalOpen(true);
  };

  const toggleAuthoritySelection = (id) => {
    setForm((prev) => {
      const exists = prev.assignedAuthorities.includes(id);
      return {
        ...prev,
        assignedAuthorities: exists
          ? prev.assignedAuthorities.filter((item) => item !== id)
          : [...prev.assignedAuthorities, id],
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setNotice({ type: "", text: "" });
    try {
      setSaving(true);
      let res;
      if (editingId) {
        res = await API.patch(`/admin/departments/${editingId}`, form);
      } else {
        res = await API.post("/admin/departments", form);
      }
      setNotice({ type: "success", text: res.data.message });
      setModalOpen(false);
      await loadDepartments();
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to save department.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (dept) => {
    const nextActive = !dept.isActive;
    if (
      !window.confirm(
        `${nextActive ? "Activate" : "Deactivate"} ${dept.name}? Existing historical complaints remain preserved.`
      )
    ) {
      return;
    }

    setNotice({ type: "", text: "" });
    try {
      const res = await API.patch(`/admin/departments/${dept._id}/status`, {
        isActive: nextActive,
      });
      setNotice({ type: "success", text: res.data.message });
      await loadDepartments();
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to update department status.",
      });
    }
  };

  return (
    <section className="admin-page-card">
      <div className="admin-section-heading">
        <div>
          <h3>Department Management</h3>
          <p>
            Configure civic departments, responsibilities, SLA deadlines, and assigned authorities.
          </p>
        </div>
        <button className="admin-primary-btn admin-btn-sm" onClick={openCreateModal}>
          <Plus size={15} /> Add Department
        </button>
      </div>

      {notice.text && (
        <div
          className={`admin-message ${notice.type === "success" ? "admin-success" : "admin-error"}`}
          style={{ marginBottom: 16 }}
        >
          {notice.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          {notice.text}
        </div>
      )}

      <div className="admin-filters-bar">
        <div className="admin-search-box">
          <Search size={15} />
          <input
            placeholder="Search department name, code, or description..."
            aria-label="Search departments"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="admin-select"
          aria-label="Filter departments by active status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
        <button className="admin-primary-btn admin-btn-sm" onClick={loadDepartments}>
          Apply
        </button>
      </div>

      {loading ? (
        <div className="admin-empty-state"><p>Loading departments...</p></div>
      ) : departments.length === 0 ? (
        <div className="admin-empty-state">
          <Building2 size={35} />
          <h3>No departments found</h3>
          <p>Add a civic department to organize routing and authority assignments.</p>
        </div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Department</th>
                <th>Responsibilities</th>
                <th>SLA</th>
                <th>Authorities</th>
                <th>Complaints</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {departments.map((dept) => (
                <tr key={dept._id}>
                  <td>
                    <strong>{dept.name}</strong> ({dept.code})
                    <div style={{ fontSize: 11, color: "#89839b" }}>
                      {dept.description || "No description"}
                    </div>
                  </td>
                  <td style={{ maxWidth: 230 }}>
                    {(dept.responsibilities || []).length > 0
                      ? dept.responsibilities.join(", ")
                      : "General civic duties"}
                  </td>
                  <td>{dept.slaHours}h</td>
                  <td>
                    {(dept.assignedAuthorities || []).length > 0
                      ? dept.assignedAuthorities.map((a) => a.name).join(", ")
                      : "None assigned"}
                  </td>
                  <td>
                    <strong>{dept.stats?.totalComplaints ?? 0}</strong> total ·{" "}
                    {dept.stats?.pendingComplaints ?? 0} pending ·{" "}
                    {dept.stats?.resolvedComplaints ?? 0} resolved (
                    {dept.stats?.resolutionRate ?? 0}%)
                  </td>
                  <td>
                    <span
                      className={`admin-badge ${
                        dept.isActive ? "ab-resolved" : "ab-rejected"
                      }`}
                    >
                      {dept.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        className="admin-secondary-btn admin-btn-sm"
                        onClick={() => openEditModal(dept)}
                      >
                        <Edit3 size={13} /> Edit
                      </button>
                      <button
                        className={
                          dept.isActive ? "admin-danger-btn" : "admin-success-btn"
                        }
                        onClick={() => handleToggleStatus(dept)}
                      >
                        <Power size={13} /> {dept.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal" style={{ maxWidth: 640 }}>
            <div className="admin-modal-head">
              <h3>{editingId ? "Edit Department" : "Add Department"}</h3>
              <button
                type="button"
                className="admin-secondary-btn admin-btn-sm"
                aria-label="Close department modal"
                onClick={() => setModalOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <form className="admin-modal-body" onSubmit={handleSave}>
              <div className="admin-grid-2" style={{ marginTop: 0 }}>
                <div className="admin-form-field">
                  <label htmlFor="dept-name">Department Name</label>
                  <input
                    id="dept-name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    maxLength={120}
                    required
                  />
                </div>
                <div className="admin-form-field">
                  <label htmlFor="dept-code">Department Code</label>
                  <input
                    id="dept-code"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="e.g. PWD"
                    maxLength={20}
                    required
                  />
                </div>
                <div className="admin-form-field">
                  <label htmlFor="dept-area">Jurisdiction / Area</label>
                  <input
                    id="dept-area"
                    value={form.administrativeArea}
                    onChange={(e) => setForm({ ...form, administrativeArea: e.target.value })}
                  />
                </div>
                <div className="admin-form-field">
                  <label htmlFor="dept-sla">SLA Target (Hours)</label>
                  <input
                    id="dept-sla"
                    type="number"
                    min={1}
                    max={8760}
                    value={form.slaHours}
                    onChange={(e) => setForm({ ...form, slaHours: Number(e.target.value) })}
                    required
                  />
                </div>
              </div>

              <div className="admin-form-field">
                <label htmlFor="dept-desc">Description</label>
                <textarea
                  id="dept-desc"
                  className="admin-textarea"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  maxLength={1000}
                />
              </div>

              <div className="admin-form-field">
                <label htmlFor="dept-resp">Responsibilities (comma-separated)</label>
                <input
                  id="dept-resp"
                  value={form.responsibilities}
                  onChange={(e) => setForm({ ...form, responsibilities: e.target.value })}
                  placeholder="Road repair, Pothole filling, Signage"
                />
              </div>

              <div className="admin-form-field">
                <label htmlFor="dept-cats">Mapped Categories (comma-separated)</label>
                <input
                  id="dept-cats"
                  value={form.mappedCategories}
                  onChange={(e) => setForm({ ...form, mappedCategories: e.target.value })}
                  placeholder="Roads and Infrastructure"
                />
              </div>

              <div className="admin-form-field">
                <label>Assign Authorities to Department</label>
                <div className="admin-dept-auth-list">
                  {authorities.length === 0 ? (
                    <small>No authorities registered yet.</small>
                  ) : (
                    authorities.map((a) => (
                      <label
                        key={a._id}
                        style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 500 }}
                      >
                        <input
                          type="checkbox"
                          checked={form.assignedAuthorities.includes(a._id)}
                          onChange={() => toggleAuthoritySelection(a._id)}
                        />
                        {a.name} ({a.role?.replace(/_/g, " ")} · {a.administrativeArea})
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div className="admin-form-actions">
                <button
                  type="button"
                  className="admin-secondary-btn"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="admin-primary-btn" disabled={saving}>
                  {saving ? "Saving..." : editingId ? "Update Department" : "Create Department"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminDepartmentSection;
