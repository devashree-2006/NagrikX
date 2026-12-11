import { useState } from "react";
import {
  X,
  CheckCircle2,
  XCircle,
  UserCheck,
  SlidersHorizontal,
  ArrowUpRight,
  MapPin,
  ExternalLink,
  AlertCircle,
  Star,
  Sparkles,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import API from "../../api/axios";
import { EvidenceGallery } from "../EvidenceViewer";
import { useEscapeKey } from "../../hooks/useEscapeKey";
import { formatDate, formatDateTime, isComplaintOverdue } from "../../utils/complaintFormat";

const CATEGORY_OPTIONS = [
  "Roads and Infrastructure",
  "Water Supply",
  "Electricity",
  "Streetlights",
  "Sanitation and Waste",
  "Drainage",
  "Public Safety",
  "Other",
];

const STATUS_BADGE = {
  Submitted: "ab-submitted",
  "Under Review": "ab-submitted",
  "Under Verification": "ab-submitted",
  Verified: "ab-submitted",
  Assigned: "ab-progress",
  "In Progress": "ab-progress",
  "Resolution Submitted": "ab-review",
  "Verified Resolved": "ab-resolved",
  Resolved: "ab-resolved",
  Escalated: "ab-escalated",
  Reopened: "ab-reopened",
  Rejected: "ab-rejected",
};

function AdminComplaintModal({
  complaint,
  authorities = [],
  departments = [],
  onClose,
  onUpdated,
}) {
  const [actionPanel, setActionPanel] = useState("");
  const [verifyForm, setVerifyForm] = useState({
    priority: complaint?.priority || "Medium",
    category: complaint?.category || "",
    department: complaint?.assignedDepartment || "",
    remarks: "",
  });
  const [rejectReason, setRejectReason] = useState("");
  const [assignForm, setAssignForm] = useState({
    department: complaint?.assignedDepartment || "",
    officerId: complaint?.assignedOfficer?._id || "",
    priority: complaint?.priority || "Medium",
    dueDate: complaint?.dueDate ? new Date(complaint.dueDate).toISOString().slice(0, 10) : "",
    remarks: "",
  });
  const [priorityForm, setPriorityForm] = useState({
    priority: complaint?.priority || "Medium",
    dueDate: complaint?.dueDate ? new Date(complaint.dueDate).toISOString().slice(0, 10) : "",
  });
  const [escalateReason, setEscalateReason] = useState("");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ type: "", text: "" });
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiReport, setAiReport] = useState(null);

  useEscapeKey(Boolean(complaint), onClose);

  if (!complaint) return null;

  const isClosed = ["Verified Resolved", "Resolved", "Rejected"].includes(complaint.status);
  const canVerify = ["Submitted", "Under Review", "Under Verification", "Reopened"].includes(
    complaint.status
  );
  const activeAuthorities = authorities.filter((a) => a.accountStatus === "active");
  const activeDepts = departments.filter((d) => d.isActive);

  const runAiRecommendation = async () => {
    setAiError("");
    try {
      setAiBusy(true);
      const res = await API.post(`/admin/complaints/${complaint._id}/ai-recommend`);
      setAiReport(res.data);
      if (onUpdated && res.data.complaint) {
        await onUpdated(res.data.complaint);
      }
    } catch (err) {
      setAiError(err.response?.data?.message || "Unable to run routing and duplicate check.");
    } finally {
      setAiBusy(false);
    }
  };

  const applyAiSuggestions = () => {
    const ai = aiReport?.ai;
    if (!ai?.available) return;
    if (ai.recommendedDepartment) {
      setVerifyForm((prev) => ({
        ...prev,
        department: ai.recommendedDepartment,
        category: ai.suggestedCategory || prev.category,
      }));
      setAssignForm((prev) => ({
        ...prev,
        department: ai.recommendedDepartment,
      }));
    } else if (ai.suggestedCategory) {
      setVerifyForm((prev) => ({ ...prev, category: ai.suggestedCategory }));
    }
    setActionPanel(canVerify ? "verify" : "assign");
    setNotice({
      type: "success",
      text: "AI suggestions pre-filled below. Review and confirm to apply changes.",
    });
  };

  const runAction = async (fn) => {
    setNotice({ type: "", text: "" });
    try {
      setBusy(true);
      const res = await fn();
      setNotice({ type: "success", text: res.data.message });
      setActionPanel("");
      if (onUpdated && res.data.complaint) {
        await onUpdated(res.data.complaint);
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to complete action.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
      <div className="admin-modal">
        <div className="admin-modal-head">
          <div>
            <small style={{ color: "#89839b", fontWeight: 700 }}>
              {complaint.complaintId} · {complaint.category}
            </small>
            <h3>{complaint.title}</h3>
          </div>
          <button className="admin-secondary-btn admin-btn-sm" onClick={onClose} aria-label="Close complaint modal">
            <X size={15} /> Close
          </button>
        </div>

        <div className="admin-modal-body">
          {notice.text && (
            <div className={`admin-message ${notice.type === "success" ? "admin-success" : "admin-error"}`}>
              {notice.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {notice.text}
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <span className={`admin-badge ${STATUS_BADGE[complaint.status] || "ab-submitted"}`}>
              {complaint.status}
            </span>
            <span className="admin-badge ab-submitted">
              Priority: {complaint.priority || "Medium"}
            </span>
            {isComplaintOverdue(complaint) && (
              <span className="admin-badge ab-escalated">Overdue SLA</span>
            )}
          </div>

          <div className="admin-detail-grid">
            <div>
              <small>Citizen</small>
              <strong>
                {complaint.citizen?.name} ({complaint.citizen?.email} · {complaint.citizen?.phone})
              </strong>
            </div>
            <div>
              <small>Department & Assigned Authority</small>
              <strong>
                {complaint.assignedDepartment} ·{" "}
                {complaint.assignedOfficer
                  ? `${complaint.assignedOfficer.name} (${complaint.assignedOfficer.role?.replace(/_/g, " ")})`
                  : "Unassigned"}
              </strong>
            </div>
            <div>
              <small>Location & Administrative Area</small>
              <strong>
                {complaint.location?.address}
                {complaint.administrativeArea ? ` (${complaint.administrativeArea})` : ""}
              </strong>
              {typeof complaint.location?.coordinates?.latitude === "number" &&
                typeof complaint.location?.coordinates?.longitude === "number" && (
                  <div style={{ marginTop: 4 }}>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${complaint.location.coordinates.latitude}&mlon=${complaint.location.coordinates.longitude}#map=16/${complaint.location.coordinates.latitude}/${complaint.location.coordinates.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "#684bb3", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 4 }}
                    >
                      <MapPin size={12} /> View Coordinates <ExternalLink size={11} />
                    </a>
                  </div>
                )}
            </div>
            <div>
              <small>Submitted / Due Date</small>
              <strong>
                {formatDateTime(complaint.createdAt)} · Due: {formatDate(complaint.dueDate)}
              </strong>
            </div>
          </div>

          <div>
            <strong style={{ display: "block", fontSize: 12, marginBottom: 5 }}>Description</strong>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, color: "#4a4359" }}>
              {complaint.description}
            </p>
          </div>

          {complaint.aiMetadata?.aiAnalyzed && (
            <div className="ai-assist-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 12.5, display: "flex", alignItems: "center", gap: 6, color: "#3d2c8d" }}>
                  <Sparkles size={14} /> Recorded AI Triage Audit
                </strong>
                <span className="ai-badge-chip">
                  {complaint.aiMetadata.provider || "AI"} · {complaint.aiMetadata.model || "Verified"}
                </span>
              </div>
              <div className="ai-result-grid" style={{ marginTop: 8 }}>
                <div className="ai-result-item">
                  <small>AI Suggested Category</small>
                  <strong>
                    {complaint.aiMetadata.suggestedCategory || "—"}{" "}
                    {typeof complaint.aiMetadata.categoryConfidence === "number"
                      ? `(${Math.round(complaint.aiMetadata.categoryConfidence * 100)}%)`
                      : ""}
                  </strong>
                  <span>
                    Human Confirmed: {complaint.category}
                    {complaint.aiMetadata.citizenOverrodeCategory ? " (Overridden)" : ""}
                  </span>
                </div>
                <div className="ai-result-item">
                  <small>AI Recommended Department</small>
                  <strong>
                    {complaint.aiMetadata.recommendedDepartment || "—"}{" "}
                    {typeof complaint.aiMetadata.departmentConfidence === "number"
                      ? `(${Math.round(complaint.aiMetadata.departmentConfidence * 100)}%)`
                      : ""}
                  </strong>
                  <span>
                    Current Dept: {complaint.assignedDepartment}
                    {complaint.aiMetadata.citizenOverrodeDepartment ? " (Overridden)" : ""}
                  </span>
                </div>
              </div>
            </div>
          )}

          {!isClosed && (
            <div className="ai-assist-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div>
                  <strong style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6, color: "#3d2c8d" }}>
                    <Sparkles size={15} /> AI Routing &amp; Duplicate Assistant
                  </strong>
                  <div style={{ fontSize: 12, color: "#5e5673", marginTop: 2 }}>
                    Check recommended category, active department routing, and nearby similar grievances.
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-secondary-btn admin-btn-sm"
                  onClick={runAiRecommendation}
                  disabled={aiBusy}
                >
                  {aiBusy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                  {aiBusy ? "Analyzing..." : "Run Routing & Duplicate Check"}
                </button>
              </div>

              {aiError && (
                <div className="admin-message admin-error" style={{ marginTop: 10 }}>
                  <AlertCircle size={15} /> {aiError}
                </div>
              )}

              {aiReport && (
                <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                  {!aiReport.ai?.available ? (
                    <div className="admin-message admin-error" style={{ margin: 0 }}>
                      <AlertCircle size={15} />
                      <span>
                        {aiReport.ai?.message ||
                          "AI classification is unavailable right now. Use manual verification and department routing."}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="ai-result-grid">
                        <div className="ai-result-item">
                          <small>
                            Suggested Category (
                            {typeof aiReport.ai.categoryConfidence === "number"
                              ? `${Math.round(aiReport.ai.categoryConfidence * 100)}% confidence`
                              : "Suggested"}
                            )
                          </small>
                          <strong>{aiReport.ai.suggestedCategory}</strong>
                          <span>{aiReport.ai.categoryReason}</span>
                        </div>
                        <div className="ai-result-item">
                          <small>
                            Recommended Department (
                            {typeof aiReport.ai.departmentConfidence === "number"
                              ? `${Math.round(aiReport.ai.departmentConfidence * 100)}% confidence`
                              : "Suggested"}
                            )
                          </small>
                          <strong>{aiReport.ai.recommendedDepartment}</strong>
                          <span>{aiReport.ai.departmentReason}</span>
                        </div>
                      </div>
                      <div>
                        <button
                          type="button"
                          className="admin-primary-btn admin-btn-sm"
                          onClick={applyAiSuggestions}
                        >
                          Apply AI Suggestions to {canVerify ? "Verify" : "Assign"} Form
                        </button>
                      </div>
                    </>
                  )}

                  {aiReport.duplicateCheck?.potentialDuplicates?.length > 0 ? (
                    <div className="ai-dup-box">
                      <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                        <AlertTriangle size={14} /> Potential Related / Duplicate Complaints (
                        {aiReport.duplicateCheck.detectionMethod === "ai_semantic_plus_text_geo"
                          ? "AI + Geo Check"
                          : "Text & Location Check"}
                        )
                      </strong>
                      {aiReport.duplicateCheck.potentialDuplicates.map((dup) => (
                        <div key={dup.complaintId} className="ai-dup-item">
                          <div>
                            <strong>{dup.complaintId}</strong> · {dup.title} ({dup.status})
                          </div>
                          <div style={{ fontSize: 12, color: "#5e5673", marginTop: 2 }}>
                            {dup.reason}
                            {dup.distanceMeters != null ? ` · ${dup.distanceMeters}m away` : ""}
                            {dup.similarityScore != null
                              ? ` · ${Math.round(dup.similarityScore * 100)}% match`
                              : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: "#4a4359" }}>
                      No similar open or recent complaints detected nearby (
                      {aiReport.duplicateCheck?.detectionMethod === "ai_semantic_plus_text_geo"
                        ? "AI + Geo Check"
                        : "Text & Location Check"}
                      ).
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {complaint.evidence?.length > 0 && (
            <div>
              <strong style={{ display: "block", fontSize: 12, marginBottom: 7 }}>Citizen Evidence</strong>
              <EvidenceGallery items={complaint.evidence} label="Evidence" />
            </div>
          )}

          {complaint.rejectionReason && (
            <div className="admin-message admin-error">
              <XCircle size={16} />
              <div>
                <strong>Rejection Reason:</strong> {complaint.rejectionReason}
              </div>
            </div>
          )}

          {complaint.authorityResolution?.message && (
            <div className="admin-message admin-success">
              <CheckCircle2 size={16} />
              <div>
                <strong>Resolution Report:</strong> {complaint.authorityResolution.message}
              </div>
            </div>
          )}

          {complaint.citizenReviewedAt && (
            <div className="admin-action-box">
              <strong style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                <Star size={14} color="#d99b00" fill="#d99b00" />
                Citizen Feedback: {complaint.citizenRating}/5 Stars (
                {complaint.verification?.citizenDecision || "reviewed"})
              </strong>
              {complaint.citizenReview && (
                <p style={{ margin: 0, fontSize: 12, color: "#4a4359" }}>
                  {complaint.citizenReview}
                </p>
              )}
            </div>
          )}

          {!isClosed && (
            <div className="admin-action-box">
              <strong style={{ fontSize: 12 }}>Administrative Controls</strong>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {canVerify && (
                  <button
                    className="admin-success-btn"
                    onClick={() => setActionPanel(actionPanel === "verify" ? "" : "verify")}
                  >
                    <CheckCircle2 size={14} /> Verify
                  </button>
                )}
                <button
                  className="admin-primary-btn admin-btn-sm"
                  onClick={() => setActionPanel(actionPanel === "assign" ? "" : "assign")}
                >
                  <UserCheck size={14} /> {complaint.assignedOfficer ? "Reassign" : "Assign"}
                </button>
                <button
                  className="admin-secondary-btn admin-btn-sm"
                  onClick={() => setActionPanel(actionPanel === "priority" ? "" : "priority")}
                >
                  <SlidersHorizontal size={14} /> Priority & SLA
                </button>
                <button
                  className="admin-danger-btn"
                  onClick={() => setActionPanel(actionPanel === "escalate" ? "" : "escalate")}
                >
                  <ArrowUpRight size={14} /> Escalate
                </button>
                <button
                  className="admin-danger-btn"
                  onClick={() => setActionPanel(actionPanel === "reject" ? "" : "reject")}
                >
                  <XCircle size={14} /> Reject
                </button>
              </div>

              {actionPanel === "verify" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(() =>
                      API.patch(`/admin/complaints/${complaint._id}/verify`, verifyForm)
                    );
                  }}
                  style={{ display: "flex", flexDirection: "column", gap: 10 }}
                >
                  <div className="admin-grid-2" style={{ marginTop: 0 }}>
                    <select
                      className="admin-select"
                      aria-label="Verification category"
                      value={verifyForm.category}
                      onChange={(e) => setVerifyForm({ ...verifyForm, category: e.target.value })}
                    >
                      <option value="">Keep Current Category ({complaint.category})</option>
                      {CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                    <select
                      className="admin-select"
                      aria-label="Verification priority"
                      value={verifyForm.priority}
                      onChange={(e) => setVerifyForm({ ...verifyForm, priority: e.target.value })}
                    >
                      <option value="Low">Low Priority</option>
                      <option value="Medium">Medium Priority</option>
                      <option value="High">High Priority</option>
                      <option value="Critical">Critical Priority</option>
                    </select>
                  </div>
                  <select
                    className="admin-select"
                    aria-label="Verification department"
                    value={verifyForm.department}
                    onChange={(e) => setVerifyForm({ ...verifyForm, department: e.target.value })}
                  >
                    <option value="">Keep Current Department ({complaint.assignedDepartment})</option>
                    {activeDepts.map((d) => (
                      <option key={d._id} value={d.name}>{d.name}</option>
                    ))}
                  </select>
                  <input
                    className="admin-input"
                    placeholder="Optional verification remarks..."
                    value={verifyForm.remarks}
                    onChange={(e) => setVerifyForm({ ...verifyForm, remarks: e.target.value })}
                  />
                  <div>
                    <button type="submit" className="admin-success-btn" disabled={busy}>
                      {busy ? "Verifying..." : "Confirm Verification"}
                    </button>
                  </div>
                </form>
              )}

              {actionPanel === "assign" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(() =>
                      API.patch(`/admin/complaints/${complaint._id}/assign`, assignForm)
                    );
                  }}
                  style={{ display: "flex", flexDirection: "column", gap: 10 }}
                >
                  <div className="admin-grid-2" style={{ marginTop: 0 }}>
                    <select
                      className="admin-select"
                      value={assignForm.department}
                      onChange={(e) => setAssignForm({ ...assignForm, department: e.target.value })}
                    >
                      <option value="">Select Department</option>
                      {activeDepts.map((d) => (
                        <option key={d._id} value={d.name}>{d.name}</option>
                      ))}
                    </select>
                    <select
                      className="admin-select"
                      value={assignForm.officerId}
                      onChange={(e) => setAssignForm({ ...assignForm, officerId: e.target.value })}
                    >
                      <option value="">Select Authority (Optional)</option>
                      {activeAuthorities.map((a) => (
                        <option key={a._id} value={a._id}>
                          {a.name} ({a.role?.replace(/_/g, " ")} · {a.department} · {a.administrativeArea})
                        </option>
                      ))}
                    </select>
                    <select
                      className="admin-select"
                      value={assignForm.priority}
                      onChange={(e) => setAssignForm({ ...assignForm, priority: e.target.value })}
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Critical">Critical</option>
                    </select>
                    <input
                      type="date"
                      className="admin-input"
                      value={assignForm.dueDate}
                      onChange={(e) => setAssignForm({ ...assignForm, dueDate: e.target.value })}
                    />
                  </div>
                  <input
                    className="admin-input"
                    placeholder="Assignment note (optional)..."
                    value={assignForm.remarks}
                    onChange={(e) => setAssignForm({ ...assignForm, remarks: e.target.value })}
                  />
                  <div>
                    <button type="submit" className="admin-primary-btn admin-btn-sm" disabled={busy}>
                      {busy ? "Saving..." : "Save Assignment"}
                    </button>
                  </div>
                </form>
              )}

              {actionPanel === "priority" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(() =>
                      API.patch(`/admin/complaints/${complaint._id}/priority`, priorityForm)
                    );
                  }}
                  style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}
                >
                  <select
                    className="admin-select"
                    value={priorityForm.priority}
                    onChange={(e) => setPriorityForm({ ...priorityForm, priority: e.target.value })}
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                  <input
                    type="date"
                    className="admin-input"
                    value={priorityForm.dueDate}
                    onChange={(e) => setPriorityForm({ ...priorityForm, dueDate: e.target.value })}
                  />
                  <button type="submit" className="admin-primary-btn admin-btn-sm" disabled={busy}>
                    {busy ? "Updating..." : "Update Priority & SLA"}
                  </button>
                </form>
              )}

              {actionPanel === "escalate" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(() =>
                      API.post(`/admin/complaints/${complaint._id}/escalate`, {
                        reason: escalateReason,
                      })
                    );
                  }}
                  style={{ display: "flex", flexDirection: "column", gap: 10 }}
                >
                  <textarea
                    className="admin-textarea"
                    placeholder="Mandatory escalation reason (at least 5 characters)..."
                    value={escalateReason}
                    onChange={(e) => setEscalateReason(e.target.value)}
                    minLength={5}
                    required
                  />
                  <div>
                    <button type="submit" className="admin-danger-btn" disabled={busy}>
                      {busy ? "Escalating..." : "Confirm Escalation"}
                    </button>
                  </div>
                </form>
              )}

              {actionPanel === "reject" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!window.confirm("Reject this complaint permanently?")) return;
                    runAction(() =>
                      API.patch(`/admin/complaints/${complaint._id}/reject`, {
                        reason: rejectReason,
                      })
                    );
                  }}
                  style={{ display: "flex", flexDirection: "column", gap: 10 }}
                >
                  <textarea
                    className="admin-textarea"
                    placeholder="Mandatory rejection reason (at least 5 characters)..."
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    minLength={5}
                    required
                  />
                  <div>
                    <button type="submit" className="admin-danger-btn" disabled={busy}>
                      {busy ? "Rejecting..." : "Confirm Rejection"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div>
            <strong style={{ display: "block", fontSize: 12, marginBottom: 8 }}>
              Complete Timeline History
            </strong>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[...(complaint.timeline || [])].reverse().map((ev, idx) => (
                <div className="admin-timeline-item" key={ev._id || idx}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3 }}>
                    <strong>
                      {ev.action} ({ev.performedByRole?.replace(/_/g, " ")})
                    </strong>
                    <span style={{ color: "#89839b" }}>{formatDateTime(ev.createdAt)}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 12, color: "#4a4359" }}>{ev.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AdminComplaintModal;
