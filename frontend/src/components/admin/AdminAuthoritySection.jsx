import { useState, useEffect, useCallback } from "react";
import {
  Search,
  UserPlus,
  Eye,
  Edit3,
  Power,
  X,
  CheckCircle2,
  AlertCircle,
  Users,
} from "lucide-react";
import API from "../../api/axios";
import { useEscapeKey } from "../../hooks/useEscapeKey";
import { formatDate } from "../../utils/complaintFormat";

function AdminAuthoritySection({
  departments = [],
  supervisors = [],
  onInviteClick,
  onDataChanged,
}) {
  const [authorities, setAuthorities] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [filters, setFilters] = useState({
    search: "",
    role: "All",
    department: "All",
    administrativeArea: "",
    accountStatus: "All",
    page: 1,
  });
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState({ type: "", text: "" });

  const [detailTarget, setDetailTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    name: "",
    phone: "",
    role: "field_officer",
    department: "",
    administrativeArea: "",
    reportsTo: "",
  });
  const [saving, setSaving] = useState(false);

  useEscapeKey(Boolean(detailTarget), () => setDetailTarget(null));
  useEscapeKey(Boolean(editTarget), () => setEditTarget(null));

  const loadAuthorities = useCallback(
    async (custom) => {
      const active = custom || filters;
      try {
        setLoading(true);
        const params = { page: active.page, limit: 12 };
        if (active.search.trim()) params.search = active.search.trim();
        if (active.role !== "All") params.role = active.role;
        if (active.department !== "All") params.department = active.department;
        if (active.administrativeArea.trim()) {
          params.administrativeArea = active.administrativeArea.trim();
        }
        if (active.accountStatus !== "All") params.accountStatus = active.accountStatus;

        const res = await API.get("/admin/authorities", { params });
        setAuthorities(res.data.authorities || []);
        setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
      } catch (err) {
        setNotice({
          type: "error",
          text: err.response?.data?.message || "Unable to load authorities.",
        });
      } finally {
        setLoading(false);
      }
    },
    [filters]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      loadAuthorities();
    }, 0);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openProfile = async (id) => {
    setNotice({ type: "", text: "" });
    try {
      const res = await API.get(`/admin/authorities/${id}`);
      setDetailTarget(res.data.authority);
    } catch (err) {
      setNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to load authority profile.",
      });
    }
  };

  const openEdit = (auth) => {
    setNotice({ type: "", text: "" });
    setEditTarget(auth);
    setEditForm({
      name: auth.name || "",
      phone: auth.phone || "",
      role: auth.role === "officer" ? "field_officer" : auth.role,
      department: auth.department || "",
      administrativeArea: auth.administrativeArea || "",
      reportsTo: auth.reportsTo?._id || "",
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setNotice({ type: "", text: "" });
    try {
      setSaving(true);
      const res = await API.patch(`/admin/authorities/${editTarget._id}`, editForm);
      setNotice({ type: "success", text: res.data.message });
      setEditTarget(null);
      await loadAuthorities();
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to update authority details.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (auth) => {
    const nextStatus = auth.accountStatus === "active" ? "inactive" : "active";
    if (
      !window.confirm(
        `${nextStatus === "inactive" ? "Deactivate" : "Activate"} ${auth.name}'s authority account?`
      )
    ) {
      return;
    }

    setNotice({ type: "", text: "" });
    try {
      const res = await API.patch(`/admin/authorities/${auth._id}/status`, {
        accountStatus: nextStatus,
      });
      setNotice({ type: "success", text: res.data.message });
      await loadAuthorities();
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to update account status.",
      });
    }
  };

  return (
    <section className="admin-page-card">
      <div className="admin-section-heading">
        <div>
          <h3>Authority Management</h3>
          <p>
            Monitor authority profiles, reporting hierarchy, workload metrics, and account status.
          </p>
        </div>
        <button className="admin-primary-btn admin-btn-sm" onClick={onInviteClick}>
          <UserPlus size={15} /> Invite Authority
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
            placeholder="Search authority name or email..."
            aria-label="Search authority name or email"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
          />
        </div>
        <select
          className="admin-select"
          aria-label="Filter by role"
          value={filters.role}
          onChange={(e) => setFilters({ ...filters, role: e.target.value, page: 1 })}
        >
          <option value="All">All Roles</option>
          <option value="field_officer">Field Officer</option>
          <option value="senior_officer">Senior Officer</option>
          <option value="district_authority">District Authority</option>
        </select>
        <select
          className="admin-select"
          aria-label="Filter by department"
          value={filters.department}
          onChange={(e) => setFilters({ ...filters, department: e.target.value, page: 1 })}
        >
          <option value="All">All Departments</option>
          {departments.map((d) => (
            <option key={d._id} value={d.name}>{d.name}</option>
          ))}
        </select>
        <input
          className="admin-input"
          aria-label="Filter by administrative area"
          style={{ width: 150 }}
          placeholder="Area filter..."
          value={filters.administrativeArea}
          onChange={(e) =>
            setFilters({ ...filters, administrativeArea: e.target.value, page: 1 })
          }
        />
        <select
          className="admin-select"
          aria-label="Filter by account status"
          value={filters.accountStatus}
          onChange={(e) => setFilters({ ...filters, accountStatus: e.target.value, page: 1 })}
        >
          <option value="All">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <button
          className="admin-primary-btn admin-btn-sm"
          onClick={() => loadAuthorities({ ...filters, page: 1 })}
        >
          Filter
        </button>
      </div>

      {loading ? (
        <div className="admin-empty-state"><p>Loading authority directory...</p></div>
      ) : authorities.length === 0 ? (
        <div className="admin-empty-state">
          <Users size={35} />
          <h3>No authorities found</h3>
          <p>Invite new authorities or adjust your search filters.</p>
        </div>
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Authority</th>
                  <th>Role</th>
                  <th>Department & Area</th>
                  <th>Supervisor</th>
                  <th>Caseload</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {authorities.map((auth) => (
                  <tr key={auth._id}>
                    <td>
                      <strong>{auth.name}</strong>
                      <div style={{ fontSize: 11, color: "#89839b" }}>{auth.email}</div>
                    </td>
                    <td style={{ textTransform: "capitalize" }}>
                      {auth.role?.replace(/_/g, " ")}
                    </td>
                    <td>
                      <div>{auth.department || "Unassigned"}</div>
                      <small style={{ color: "#89839b" }}>{auth.administrativeArea || "—"}</small>
                    </td>
                    <td>{auth.reportsTo?.name || "—"}</td>
                    <td>
                      <strong>{auth.metrics?.totalAssigned ?? 0}</strong> assigned ·{" "}
                      {auth.metrics?.resolvedCount ?? 0} resolved ({auth.metrics?.resolutionRate ?? 0}%)
                    </td>
                    <td>
                      <span
                        className={`admin-badge ${
                          auth.accountStatus === "active" ? "ab-resolved" : "ab-rejected"
                        }`}
                      >
                        {auth.accountStatus}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          className="admin-secondary-btn admin-btn-sm"
                          onClick={() => openProfile(auth._id)}
                        >
                          <Eye size={13} /> Profile
                        </button>
                        <button
                          className="admin-secondary-btn admin-btn-sm"
                          onClick={() => openEdit(auth)}
                        >
                          <Edit3 size={13} /> Edit
                        </button>
                        <button
                          className={
                            auth.accountStatus === "active"
                              ? "admin-danger-btn"
                              : "admin-success-btn"
                          }
                          onClick={() => handleToggleStatus(auth)}
                        >
                          <Power size={13} />{" "}
                          {auth.accountStatus === "active" ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="admin-pagination">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} authorities)
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className="admin-secondary-btn admin-btn-sm"
                disabled={pagination.page <= 1}
                onClick={() => {
                  const next = { ...filters, page: pagination.page - 1 };
                  setFilters(next);
                  loadAuthorities(next);
                }}
              >
                Previous
              </button>
              <button
                className="admin-secondary-btn admin-btn-sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => {
                  const next = { ...filters, page: pagination.page + 1 };
                  setFilters(next);
                  loadAuthorities(next);
                }}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      {detailTarget && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal" style={{ maxWidth: 680 }}>
            <div className="admin-modal-head">
              <h3>Authority Profile · {detailTarget.name}</h3>
              <button
                className="admin-secondary-btn admin-btn-sm"
                aria-label="Close authority profile modal"
                onClick={() => setDetailTarget(null)}
              >
                <X size={15} /> Close
              </button>
            </div>
            <div className="admin-modal-body">
              <div className="admin-detail-grid">
                <div><small>Email</small><strong>{detailTarget.email}</strong></div>
                <div><small>Phone</small><strong>{detailTarget.phone}</strong></div>
                <div><small>Role</small><strong style={{ textTransform: "capitalize" }}>{detailTarget.role?.replace(/_/g, " ")}</strong></div>
                <div><small>Account Status</small><strong>{detailTarget.accountStatus}</strong></div>
                <div><small>Department</small><strong>{detailTarget.department || "Unassigned"}</strong></div>
                <div><small>Administrative Area</small><strong>{detailTarget.administrativeArea || "—"}</strong></div>
                <div><small>Reports To</small><strong>{detailTarget.reportsTo ? `${detailTarget.reportsTo.name} (${detailTarget.reportsTo.role?.replace(/_/g, " ")})` : "None"}</strong></div>
                <div><small>Performance</small><strong>{detailTarget.metrics?.resolvedCount ?? 0} / {detailTarget.metrics?.totalAssigned ?? 0} resolved ({detailTarget.metrics?.resolutionRate ?? 0}%)</strong></div>
              </div>

              {detailTarget.directReports?.length > 0 && (
                <div>
                  <strong style={{ display: "block", fontSize: 12, marginBottom: 6 }}>
                    Direct Reports ({detailTarget.directReports.length})
                  </strong>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {detailTarget.directReports.map((rep) => (
                      <span className="admin-badge ab-submitted" key={rep._id}>
                        {rep.name} ({rep.role?.replace(/_/g, " ")})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <strong style={{ display: "block", fontSize: 12, marginBottom: 6 }}>
                  Recent Assignments
                </strong>
                {!detailTarget.recentAssignments?.length ? (
                  <p style={{ fontSize: 12, color: "#89839b" }}>No assigned complaints yet.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {detailTarget.recentAssignments.map((c) => (
                      <div className="admin-timeline-item" key={c._id}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                          <strong>{c.complaintId} · {c.title}</strong>
                          <span>{c.status} · Due {formatDate(c.dueDate)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {editTarget && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal" style={{ maxWidth: 560 }}>
            <div className="admin-modal-head">
              <h3>Edit Authority · {editTarget.name}</h3>
              <button
                className="admin-secondary-btn admin-btn-sm"
                aria-label="Close edit authority modal"
                onClick={() => setEditTarget(null)}
              >
                <X size={15} />
              </button>
            </div>
            <form className="admin-modal-body" onSubmit={handleEditSubmit}>
              <div className="admin-grid-2" style={{ marginTop: 0 }}>
                <div className="admin-form-field">
                  <label htmlFor="edit-auth-name">Full Name</label>
                  <input
                    id="edit-auth-name"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    required
                  />
                </div>
                <div className="admin-form-field">
                  <label htmlFor="edit-auth-phone">Phone</label>
                  <input
                    id="edit-auth-phone"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    required
                  />
                </div>
                <div className="admin-form-field">
                  <label htmlFor="edit-auth-role">Authority Level</label>
                  <select
                    id="edit-auth-role"
                    className="admin-select"
                    value={editForm.role}
                    onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  >
                    <option value="field_officer">Field Officer</option>
                    <option value="senior_officer">Senior Officer</option>
                    <option value="district_authority">District Authority</option>
                  </select>
                </div>
                <div className="admin-form-field">
                  <label htmlFor="edit-auth-dept">Department</label>
                  <select
                    id="edit-auth-dept"
                    className="admin-select"
                    value={editForm.department}
                    onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                    required
                  >
                    <option value="">Select Department</option>
                    {departments.map((d) => (
                      <option key={d._id} value={d.name}>{d.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="admin-form-field">
                <label htmlFor="edit-auth-area">Administrative Area</label>
                <input
                  id="edit-auth-area"
                  value={editForm.administrativeArea}
                  onChange={(e) =>
                    setEditForm({ ...editForm, administrativeArea: e.target.value })
                  }
                  required
                />
              </div>

              <div className="admin-form-field">
                <label htmlFor="edit-auth-sup">Reporting Supervisor</label>
                <select
                  id="edit-auth-sup"
                  className="admin-select"
                  value={editForm.reportsTo}
                  onChange={(e) => setEditForm({ ...editForm, reportsTo: e.target.value })}
                >
                  <option value="">No supervisor assigned</option>
                  {supervisors
                    .filter((s) => String(s._id) !== String(editTarget._id))
                    .map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name} ({s.role?.replace(/_/g, " ")} · {s.department || "Admin"})
                      </option>
                    ))}
                </select>
              </div>

              <div className="admin-form-actions">
                <button
                  type="button"
                  className="admin-secondary-btn"
                  onClick={() => setEditTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="admin-primary-btn" disabled={saving}>
                  {saving ? "Saving..." : "Save Authority"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminAuthoritySection;
