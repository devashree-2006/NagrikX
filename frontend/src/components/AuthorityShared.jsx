import { useState } from "react";
import {
  X,
  MapPin,
  Clock,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  KeyRound,
  UserRound,
  LogOut,
} from "lucide-react";
import API from "../api/axios";
import { EvidenceGallery } from "./EvidenceViewer";
import { NotificationPreferencesCard } from "./NotificationWidgets";
import { useEscapeKey } from "../hooks/useEscapeKey";
import {
  formatDateTime,
  formatDate,
  isComplaintOverdue,
} from "../utils/complaintFormat";

export function StatusBadge({ status }) {
  const map = {
    Submitted: "badge-submitted",
    "Under Review": "badge-submitted",
    "Under Verification": "badge-submitted",
    Verified: "badge-submitted",
    Assigned: "badge-progress",
    "In Progress": "badge-progress",
    "Resolution Submitted": "badge-review",
    "Verified Resolved": "badge-resolved",
    Resolved: "badge-resolved",
    Escalated: "badge-escalated",
    Reopened: "badge-reopened",
    Rejected: "badge-rejected",
  };
  return <span className={`ad-badge ${map[status] || "badge-submitted"}`}>{status}</span>;
}

export function PriorityBadge({ priority = "Medium" }) {
  const cls = `priority-${String(priority).toLowerCase()}`;
  return <span className={`ad-badge ${cls}`}>{priority}</span>;
}

export function ComplaintDetailModal({ complaint, onClose, renderActions }) {
  useEscapeKey(Boolean(complaint), onClose);

  if (!complaint) return null;

  const lat = complaint.location?.coordinates?.latitude;
  const lng = complaint.location?.coordinates?.longitude;
  const hasCoords = typeof lat === "number" && typeof lng === "number";

  return (
    <div className="ad-modal-backdrop" role="dialog" aria-modal="true">
      <div className="ad-modal">
        <div className="ad-modal-header">
          <div>
            <small style={{ color: "#7b7492", fontWeight: 700 }}>
              {complaint.complaintId} · {complaint.category}
            </small>
            <h3>{complaint.title}</h3>
          </div>
          <button className="ad-btn-secondary ad-btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={16} /> Close
          </button>
        </div>

        <div className="ad-modal-body">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <StatusBadge status={complaint.status} />
            <PriorityBadge priority={complaint.priority || "Medium"} />
            {isComplaintOverdue(complaint) && (
              <span className="ad-badge badge-escalated">
                <Clock size={12} /> Overdue
              </span>
            )}
            {complaint.escalationLevel > 0 && (
              <span className="ad-badge badge-escalated">
                Escalation Level {complaint.escalationLevel}
              </span>
            )}
          </div>

          <div className="ad-detail-grid">
            <div className="ad-detail-item">
              <small>Department</small>
              <strong>{complaint.assignedDepartment || "Unassigned"}</strong>
            </div>
            <div className="ad-detail-item">
              <small>Assigned Officer</small>
              <strong>
                {complaint.assignedOfficer
                  ? `${complaint.assignedOfficer.name} (${complaint.assignedOfficer.role?.replace(/_/g, " ")})`
                  : "Unassigned"}
              </strong>
            </div>
            <div className="ad-detail-item">
              <small>Location</small>
              <strong>{complaint.location?.address || "Not provided"}</strong>
              {hasCoords && (
                <div style={{ marginTop: 4 }}>
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "#5c49e6", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    <MapPin size={12} /> {lat.toFixed(5)}, {lng.toFixed(5)} <ExternalLink size={11} />
                  </a>
                </div>
              )}
            </div>
            <div className="ad-detail-item">
              <small>Citizen Contact</small>
              <strong>
                {complaint.complainantContact?.name || complaint.citizen?.name || "Citizen"}
                {(complaint.complainantContact?.phone || complaint.citizen?.phone)
                  ? ` · ${complaint.complainantContact?.phone || complaint.citizen?.phone}`
                  : ""}
              </strong>
              {(complaint.complainantContact?.email || complaint.citizen?.email) && (
                <div style={{ fontSize: 12, color: "#5b5374", marginTop: 2 }}>
                  {complaint.complainantContact?.email || complaint.citizen?.email}
                </div>
              )}
            </div>
            <div className="ad-detail-item">
              <small>Submitted On</small>
              <strong>{formatDateTime(complaint.createdAt)}</strong>
            </div>
            <div className="ad-detail-item">
              <small>Target Due Date</small>
              <strong>{formatDate(complaint.dueDate)}</strong>
            </div>
          </div>

          <div>
            <strong style={{ display: "block", fontSize: 13, marginBottom: 6 }}>Description</strong>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, color: "#443d5c" }}>
              {complaint.description}
            </p>
          </div>

          {complaint.evidence?.length > 0 && (
            <div>
              <strong style={{ display: "block", fontSize: 13, marginBottom: 6 }}>Citizen Evidence</strong>
              <EvidenceGallery items={complaint.evidence} label="Evidence" />
            </div>
          )}

          {complaint.authorityResolution?.message && (
            <div style={{ padding: 14, borderRadius: 12, background: "#f2faf6", border: "1px solid #cdebd9" }}>
              <strong style={{ display: "block", fontSize: 12.5, color: "#197149", marginBottom: 4 }}>
                Submitted Resolution Report ({formatDateTime(complaint.authorityResolution.submittedAt)})
              </strong>
              <p style={{ margin: 0, fontSize: 13, color: "#285540" }}>
                {complaint.authorityResolution.message}
              </p>
            </div>
          )}

          {complaint.inspectionNotes?.length > 0 && (
            <div>
              <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>Inspection Notes</strong>
              <div className="ad-timeline">
                {complaint.inspectionNotes.map((entry, idx) => (
                  <div className="ad-timeline-item" key={entry._id || idx}>
                    <div className="ad-timeline-top">
                      <strong>{entry.addedBy?.name || "Officer"}</strong>
                      <span style={{ color: "#7b7492" }}>{formatDateTime(entry.addedAt)}</span>
                    </div>
                    <p>{entry.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {complaint.infoRequests?.length > 0 && (
            <div>
              <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>
                Additional Information Requests
              </strong>
              <div className="ad-timeline">
                {complaint.infoRequests.map((reqItem, idx) => (
                  <div className="ad-timeline-item" key={reqItem._id || idx}>
                    <div className="ad-timeline-top">
                      <strong>Requested by {reqItem.requestedBy?.name || "Officer"}</strong>
                      <span style={{ color: "#7b7492" }}>{formatDateTime(reqItem.requestedAt)}</span>
                    </div>
                    <p>{reqItem.message}</p>
                    {reqItem.response && (
                      <p style={{ marginTop: 6, color: "#1d70b8" }}>
                        Citizen response: {reqItem.response}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {renderActions && renderActions(complaint)}

          {complaint.timeline?.length > 0 && (
            <div>
              <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>Activity Timeline</strong>
              <div className="ad-timeline">
                {[...complaint.timeline].reverse().map((event, idx) => (
                  <div className="ad-timeline-item" key={event._id || idx}>
                    <div className="ad-timeline-top">
                      <strong>{event.action}</strong>
                      <span style={{ color: "#7b7492" }}>{formatDateTime(event.createdAt)}</span>
                    </div>
                    <p>{event.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AccountProfilePanel({ user, onUserUpdate, onLogout }) {
  const [profile, setProfile] = useState({
    name: user?.name || "",
    phone: user?.phone || "",
  });
  const [passwords, setPasswords] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [profileMsg, setProfileMsg] = useState({ type: "", text: "" });
  const [passwordMsg, setPasswordMsg] = useState({ type: "", text: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileMsg({ type: "", text: "" });
    try {
      setSavingProfile(true);
      const res = await API.put("/auth/profile", profile);
      setProfileMsg({ type: "success", text: res.data.message || "Profile updated." });
      if (onUserUpdate && res.data.user) {
        onUserUpdate(res.data.user);
      }
    } catch (err) {
      setProfileMsg({
        type: "error",
        text: err.response?.data?.message || "Unable to update profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSave = async (e) => {
    e.preventDefault();
    setPasswordMsg({ type: "", text: "" });
    if (passwords.newPassword.length < 8) {
      setPasswordMsg({ type: "error", text: "New password must be at least 8 characters." });
      return;
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      setPasswordMsg({ type: "error", text: "New passwords do not match." });
      return;
    }

    try {
      setSavingPassword(true);
      const res = await API.put("/auth/change-password", {
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswordMsg({ type: "success", text: res.data.message || "Password updated." });
      setPasswords({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPasswordMsg({
        type: "error",
        text: err.response?.data?.message || "Unable to update password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="ad-grid-2">
      <section className="ad-card">
        <div className="ad-card-header">
          <div>
            <h3><UserRound size={17} style={{ verticalAlign: "middle", marginRight: 6 }} /> Authority Profile</h3>
            <p>Update your contact details. Role and jurisdiction are managed by Admin.</p>
          </div>
        </div>

        <div className="ad-detail-grid" style={{ marginBottom: 18 }}>
          <div className="ad-detail-item">
            <small>Official Email</small>
            <strong>{user?.email || "N/A"}</strong>
          </div>
          <div className="ad-detail-item">
            <small>Authority Role</small>
            <strong style={{ textTransform: "capitalize" }}>
              {user?.role?.replace(/_/g, " ") || "Authority"}
            </strong>
          </div>
          <div className="ad-detail-item">
            <small>Department</small>
            <strong>{user?.department || "District-wide / Unassigned"}</strong>
          </div>
          <div className="ad-detail-item">
            <small>Administrative Area</small>
            <strong>{user?.administrativeArea || "Not set"}</strong>
          </div>
        </div>

        <form onSubmit={handleProfileSave} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="ad-field">
            <label htmlFor="prof-name">Full Name</label>
            <input
              id="prof-name"
              className="ad-input"
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              maxLength={100}
              required
            />
          </div>
          <div className="ad-field">
            <label htmlFor="prof-phone">Phone Number</label>
            <input
              id="prof-phone"
              className="ad-input"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
              maxLength={20}
              required
            />
          </div>

          {profileMsg.text && (
            <div className={`ad-alert ${profileMsg.type}`}>
              {profileMsg.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {profileMsg.text}
            </div>
          )}

          <div>
            <button className="ad-btn-primary" type="submit" disabled={savingProfile}>
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>
      </section>

      <section className="ad-card">
        <div className="ad-card-header">
          <div>
            <h3><KeyRound size={17} style={{ verticalAlign: "middle", marginRight: 6 }} /> Security & Password</h3>
            <p>Change your account password securely.</p>
          </div>
        </div>

        <form onSubmit={handlePasswordSave} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="ad-field">
            <label htmlFor="curr-pass">Current Password</label>
            <input
              id="curr-pass"
              type="password"
              autoComplete="current-password"
              className="ad-input"
              value={passwords.currentPassword}
              onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
              required
            />
          </div>
          <div className="ad-field">
            <label htmlFor="new-pass">New Password</label>
            <input
              id="new-pass"
              type="password"
              autoComplete="new-password"
              className="ad-input"
              minLength={8}
              maxLength={128}
              value={passwords.newPassword}
              onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
              required
            />
          </div>
          <div className="ad-field">
            <label htmlFor="conf-pass">Confirm New Password</label>
            <input
              id="conf-pass"
              type="password"
              autoComplete="new-password"
              className="ad-input"
              minLength={8}
              maxLength={128}
              value={passwords.confirmPassword}
              onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })}
              required
            />
          </div>

          {passwordMsg.text && (
            <div className={`ad-alert ${passwordMsg.type}`}>
              {passwordMsg.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {passwordMsg.text}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            {onLogout && (
              <button type="button" className="ad-btn-secondary" onClick={onLogout}>
                <LogOut size={15} />
                Sign Out
              </button>
            )}
            <button className="ad-btn-primary" type="submit" disabled={savingPassword}>
              <ShieldCheck size={15} />
              {savingPassword ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </section>

      <div style={{ gridColumn: "1 / -1" }}>
        <NotificationPreferencesCard user={user} onUserUpdate={onUserUpdate} />
      </div>
    </div>
  );
}
