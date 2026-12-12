import { useState, useEffect, useCallback } from "react";
import {
  Phone,
  Mail,
  MapPin,
  Plus,
  Edit3,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Power,
} from "lucide-react";
import API from "../../api/axios";
import { formatDate } from "../../utils/complaintFormat";

const PRIMARY_DEPARTMENTS = [
  "Electricity Department",
  "Roadways Department",
  "Water Supply Department",
];

const EMPTY_FORM = {
  name: "",
  designation: "",
  department: "Electricity Department",
  phone: "",
  email: "",
  ward: "",
  locality: "",
  administrativeArea: "",
  latitude: "",
  longitude: "",
  verificationStatus: "verified",
  isActive: true,
};

function AdminContactsSection({ departments = [], onDataChanged }) {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterDept, setFilterDept] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [search, setSearch] = useState("");
  const [banner, setBanner] = useState({ type: "", text: "" });
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const departmentChoices = Array.from(
    new Set([
      ...PRIMARY_DEPARTMENTS,
      ...departments.filter((d) => d?.isActive).map((d) => d.name),
    ])
  );

  const loadContacts = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (filterDept !== "All") params.department = filterDept;
      if (filterStatus !== "All") params.verificationStatus = filterStatus;
      if (search.trim()) params.search = search.trim();
      const res = await API.get("/admin/authority-contacts", { params });
      setContacts(res.data?.contacts || []);
    } catch (err) {
      setBanner({
        type: "error",
        text: err.response?.data?.message || "Unable to load official contacts.",
      });
    } finally {
      setLoading(false);
    }
  }, [filterDept, filterStatus, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadContacts();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadContacts]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
    setBanner({ type: "", text: "" });
  };

  const openEdit = (c) => {
    setEditingId(c._id);
    setForm({
      name: c.name || "",
      designation: c.designation || "",
      department: c.department || "Electricity Department",
      phone: c.phone || "",
      email: c.email || "",
      ward: c.ward || "",
      locality: c.locality || "",
      administrativeArea: c.administrativeArea || "",
      latitude:
        typeof c.coordinates?.latitude === "number"
          ? String(c.coordinates.latitude)
          : "",
      longitude:
        typeof c.coordinates?.longitude === "number"
          ? String(c.coordinates.longitude)
          : "",
      verificationStatus: c.verificationStatus || "verified",
      isActive: c.isActive !== false,
    });
    setShowForm(true);
    setBanner({ type: "", text: "" });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setBanner({ type: "", text: "" });
    if (!form.phone.trim() && !form.email.trim()) {
      setBanner({
        type: "error",
        text: "Please enter at least a verified phone/helpline number or an official email address.",
      });
      return;
    }
    try {
      setSaving(true);
      const payload = {
        ...form,
        latitude: form.latitude !== "" ? Number(form.latitude) : null,
        longitude: form.longitude !== "" ? Number(form.longitude) : null,
      };
      if (editingId) {
        const res = await API.patch(`/admin/authority-contacts/${editingId}`, payload);
        setBanner({ type: "success", text: res.data?.message || "Official contact updated." });
      } else {
        const res = await API.post("/admin/authority-contacts", payload);
        setBanner({ type: "success", text: res.data?.message || "Verified authority contact saved." });
      }
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await loadContacts();
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setBanner({
        type: "error",
        text: err.response?.data?.message || "Unable to save authority contact.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (c) => {
    setBanner({ type: "", text: "" });
    try {
      setBusyId(c._id);
      const res = await API.patch(`/admin/authority-contacts/${c._id}/status`);
      setBanner({ type: "success", text: res.data?.message || "Contact status updated." });
      await loadContacts();
    } catch (err) {
      setBanner({
        type: "error",
        text: err.response?.data?.message || "Unable to update contact status.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyToggle = async (c) => {
    setBanner({ type: "", text: "" });
    const nextStatus = c.verificationStatus === "verified" ? "pending" : "verified";
    try {
      setBusyId(c._id);
      const res = await API.patch(`/admin/authority-contacts/${c._id}`, {
        verificationStatus: nextStatus,
      });
      setBanner({
        type: "success",
        text: res.data?.message || `Contact marked ${nextStatus}.`,
      });
      await loadContacts();
    } catch (err) {
      setBanner({
        type: "error",
        text: err.response?.data?.message || "Unable to update verification status.",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="admin-page-card">
      <div className="admin-section-heading">
        <div>
          <h3>Verified Lower-Level Authority Contacts</h3>
          <p>
            Manage official phone numbers, emails, wards, and GPS jurisdictions shown to citizens for direct call/email outreach.
          </p>
        </div>
        <button type="button" className="admin-primary-btn admin-btn-sm" onClick={openCreate}>
          <Plus size={15} /> Add Official Contact
        </button>
      </div>

      {banner.text && (
        <div
          className={`admin-message ${
            banner.type === "success" ? "admin-success" : "admin-error"
          }`}
          style={{ marginBottom: 14 }}
        >
          {banner.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          {banner.text}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          style={{
            background: "#FAF9FE",
            border: "1px solid #DFDBF4",
            borderRadius: 14,
            padding: 18,
            marginBottom: 18,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 12,
          }}
        >
          <div className="admin-form-field">
            <label htmlFor="ac-name">Official Name *</label>
            <input
              id="ac-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Junior Engineer Ramesh Rao"
              required
            />
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-desig">Designation *</label>
            <input
              id="ac-desig"
              value={form.designation}
              onChange={(e) => setForm({ ...form, designation: e.target.value })}
              placeholder="e.g. Junior Engineer (Electricity)"
              required
            />
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-dept">Department *</label>
            <select
              id="ac-dept"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              required
            >
              {departmentChoices.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-phone">Verified Phone / Helpline</label>
            <input
              id="ac-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="e.g. 1912 or 08258-235664"
            />
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-email">Official Email (if published)</label>
            <input
              id="ac-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="Leave blank if no official email is published"
            />
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-area">District / Jurisdiction *</label>
            <input
              id="ac-area"
              value={form.administrativeArea}
              onChange={(e) => setForm({ ...form, administrativeArea: e.target.value })}
              placeholder="e.g. Mangalore"
              required
            />
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-ward">Ward (optional)</label>
            <input
              id="ac-ward"
              value={form.ward}
              onChange={(e) => setForm({ ...form, ward: e.target.value })}
              placeholder="e.g. Ward 14"
            />
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-locality">Locality / Area (optional)</label>
            <input
              id="ac-locality"
              value={form.locality}
              onChange={(e) => setForm({ ...form, locality: e.target.value })}
              placeholder="e.g. Hampankatta"
            />
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-lat">Latitude (optional)</label>
            <input
              id="ac-lat"
              type="number"
              step="any"
              value={form.latitude}
              onChange={(e) => setForm({ ...form, latitude: e.target.value })}
              placeholder="e.g. 12.87"
            />
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-lng">Longitude (optional)</label>
            <input
              id="ac-lng"
              type="number"
              step="any"
              value={form.longitude}
              onChange={(e) => setForm({ ...form, longitude: e.target.value })}
              placeholder="e.g. 74.84"
            />
          </div>

          <div className="admin-form-field">
            <label htmlFor="ac-ver">Verification Status</label>
            <select
              id="ac-ver"
              value={form.verificationStatus}
              onChange={(e) => setForm({ ...form, verificationStatus: e.target.value })}
            >
              <option value="verified">Verified</option>
              <option value="pending">Pending Verification</option>
              <option value="unverified">Unverified</option>
            </select>
          </div>

          <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button
              type="button"
              className="admin-secondary-btn admin-btn-sm"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" className="admin-primary-btn admin-btn-sm" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Update Contact" : "Save Official Contact"}
            </button>
          </div>
        </form>
      )}

      <div className="admin-filters-bar" style={{ marginBottom: 14 }}>
        <input
          className="admin-filter-input"
          placeholder="Search officer, ward, locality..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="admin-filter-select"
          value={filterDept}
          onChange={(e) => setFilterDept(e.target.value)}
        >
          <option value="All">All Departments</option>
          {departmentChoices.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select
          className="admin-filter-select"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
        >
          <option value="All">All Verification States</option>
          <option value="verified">Verified Only</option>
          <option value="pending">Pending Verification</option>
          <option value="unverified">Unverified</option>
        </select>
      </div>

      {loading ? (
        <p style={{ fontSize: 13, color: "#6F6A8A" }}>Loading official contacts...</p>
      ) : contacts.length === 0 ? (
        <div className="admin-empty-state" style={{ minHeight: 160 }}>
          <Phone size={28} />
          <h3>No authority contacts found</h3>
          <p>Add verified phone numbers and official emails per ward/department to display on Citizen reporting.</p>
        </div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Official & Designation</th>
                <th>Department</th>
                <th>Ward / Jurisdiction</th>
                <th>Phone & Email</th>
                <th>Verification / State</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {contacts.map((c) => (
                <tr key={c._id}>
                  <td>
                    <strong>{c.name}</strong>
                    <div style={{ fontSize: 11.5, color: "#6F6A8A" }}>{c.designation}</div>
                  </td>
                  <td>{c.department}</td>
                  <td>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <MapPin size={12} />
                      {[c.ward, c.locality, c.administrativeArea].filter(Boolean).join(", ")}
                    </div>
                    {typeof c.coordinates?.latitude === "number" && (
                      <div style={{ fontSize: 11, color: "#89839b" }}>
                        GPS: {c.coordinates.latitude.toFixed(4)}, {c.coordinates.longitude?.toFixed(4)}
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ fontSize: 12 }}>
                      <Phone size={11} style={{ marginRight: 4 }} />
                      {c.phone || <span style={{ color: "#89839b" }}>Not published</span>}
                    </div>
                    <div style={{ fontSize: 11.5, color: c.email ? "#5C49E6" : "#89839b" }}>
                      <Mail size={11} style={{ marginRight: 4 }} />
                      {c.email || "Not published"}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                      <span
                        className={`admin-badge ${
                          c.verificationStatus === "verified"
                            ? "ab-resolved"
                            : c.verificationStatus === "pending"
                            ? "ab-review"
                            : "ab-rejected"
                        }`}
                      >
                        <ShieldCheck size={11} style={{ marginRight: 3 }} />
                        {c.verificationStatus}
                      </span>
                      <span className={`admin-badge ${c.isActive ? "ab-progress" : "ab-rejected"}`}>
                        {c.isActive ? "Active" : "Inactive"}
                      </span>
                      {c.verifiedAt && (
                        <small style={{ fontSize: 10.5, color: "#89839b" }}>
                          Verified {formatDate(c.verifiedAt)}
                        </small>
                      )}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      <button
                        type="button"
                        className="admin-secondary-btn admin-btn-sm"
                        onClick={() => openEdit(c)}
                      >
                        <Edit3 size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        className="admin-secondary-btn admin-btn-sm"
                        disabled={busyId === c._id}
                        onClick={() => handleVerifyToggle(c)}
                      >
                        {c.verificationStatus === "verified" ? "Mark Pending" : "Verify"}
                      </button>
                      <button
                        type="button"
                        className="admin-secondary-btn admin-btn-sm"
                        disabled={busyId === c._id}
                        onClick={() => handleToggleActive(c)}
                      >
                        <Power size={12} /> {c.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default AdminContactsSection;
