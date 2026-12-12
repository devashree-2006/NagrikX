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
  Clock,
  FileText,
  Building2,
} from "lucide-react";
import API from "../../api/axios";
import { EvidenceGallery } from "../EvidenceViewer";
import { useEscapeKey } from "../../hooks/useEscapeKey";
import {
  formatDate,
  formatDateTime,
  formatReadableActivityAction,
  formatRemainingSla,
  formatRoleLabel,
  getAdminRecommendedAction,
  isComplaintOverdue,
} from "../../utils/complaintFormat";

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

const WORKFLOW_STAGES = [
  "1. Submitted",
  "2. Verified & Categorized",
  "3. Department Assigned",
  "4. Field Work",
  "5. Resolved",
];

const getStageIndex = (status) => {
  if (["Submitted", "Under Review", "Under Verification", "Reopened"].includes(status)) return 0;
  if (status === "Verified") return 1;
  if (status === "Assigned") return 2;
  if (["In Progress", "Resolution Submitted", "Escalated"].includes(status)) return 3;
  if (["Verified Resolved", "Resolved"].includes(status)) return 4;
  return 0;
};

function AdminComplaintModal({
  complaint,
  authorities = [],
  departments = [],
  initialPanel = "",
  onClose,
  onUpdated,
}) {
  const [actionPanel, setActionPanel] = useState(initialPanel || "");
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
  const slaSummary = formatRemainingSla(complaint.dueDate, complaint.status);
  const recommendedNext = getAdminRecommendedAction(complaint);
  const stageIdx = getStageIndex(complaint.status);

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
      text: "AI suggestions pre-filled into Administrative Actions below. Review and click Confirm to save your decision.",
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
            <small style={{ color: "#6f6785", fontWeight: 700 }}>
              {complaint.complaintId} · Submitted {formatDate(complaint.createdAt)}
            </small>
            <h3>{complaint.title}</h3>
          </div>
          <button
            className="admin-secondary-btn admin-btn-sm"
            onClick={onClose}
            aria-label="Close complaint modal"
          >
            <X size={15} /> Close
          </button>
        </div>

        <div className="admin-modal-body">
          {notice.text && (
            <div
              className={`admin-message ${notice.type === "success" ? "admin-success" : "admin-error"}`}
              role="status"
            >
              {notice.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {notice.text}
            </div>
          )}

          {/* Lifecycle Progress Bar */}
          {complaint.status !== "Rejected" && (
            <div className="admin-lifecycle-strip" aria-label="Complaint lifecycle progress">
              {WORKFLOW_STAGES.map((stage, i) => (
                <div
                  key={stage}
                  className={`admin-lifecycle-step ${
                    i < stageIdx ? "done" : i === stageIdx ? "current" : ""
                  }`}
                >
                  {stage}
                </div>
              ))}
            </div>
          )}

          {/* Section 1: Complaint Information */}
          <section className="admin-modal-section">
            <div className="admin-modal-section-head">
              <h4>
                <FileText size={15} /> 1. Complaint Information
              </h4>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 7, alignItems: "center" }}>
                <span className={`admin-badge ${STATUS_BADGE[complaint.status] || "ab-submitted"}`}>
                  Status: {complaint.status}
                </span>
                {isComplaintOverdue(complaint) && (
                  <span className="admin-badge ab-escalated">Overdue SLA</span>
                )}
              </div>
            </div>
            <div className="admin-detail-grid">
              <div>
                <small>Tracking ID &amp; Submission Date</small>
                <strong>
                  {complaint.complaintId} · {formatDateTime(complaint.createdAt)}
                </strong>
              </div>
              <div>
                <small>
                  {complaint.verifiedBy ? "Admin-Approved Category" : "Citizen-Submitted Category"}
                </small>
                <strong>{complaint.category}</strong>
              </div>
              <div>
                <small>Submitted By (Citizen)</small>
                <strong>
                  {complaint.complainantContact?.name || complaint.citizen?.name || "Citizen"} (
                  {complaint.complainantContact?.email || complaint.citizen?.email} ·{" "}
                  {complaint.complainantContact?.phone || complaint.citizen?.phone})
                </strong>
              </div>
              <div>
                <small>Recommended Next Admin Action</small>
                <strong style={{ color: "#5c49e6" }}>
                  {isClosed ? "Case closed — no admin action needed" : recommendedNext.label}
                </strong>
              </div>
            </div>
          </section>

          {/* Section 2: Citizen Description & Evidence */}
          <section className="admin-modal-section">
            <div className="admin-modal-section-head">
              <h4>2. Citizen Description and Evidence</h4>
            </div>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, color: "#3d3552" }}>
              {complaint.description}
            </p>
            {complaint.evidence?.length > 0 ? (
              <div style={{ marginTop: 12 }}>
                <small style={{ display: "block", color: "#6f6785", marginBottom: 6 }}>
                  Uploaded Evidence ({complaint.evidence.length})
                </small>
                <EvidenceGallery items={complaint.evidence} label="Evidence" />
              </div>
            ) : (
              <p style={{ margin: "8px 0 0", fontSize: 12.5, color: "#6f6785" }}>
                No supporting photographs or documents attached by citizen.
              </p>
            )}
          </section>

          {/* Section 3: Location */}
          <section className="admin-modal-section">
            <div className="admin-modal-section-head">
              <h4>
                <MapPin size={15} /> 3. Location
              </h4>
            </div>
            <div className="admin-detail-grid">
              <div>
                <small>Reported Address / Locality</small>
                <strong>{complaint.location?.address || "Not specified"}</strong>
              </div>
              <div>
                <small>Administrative Area &amp; Map Coordinates</small>
                <strong>
                  {complaint.administrativeArea || "Not specified"}
                  {typeof complaint.location?.coordinates?.latitude === "number" &&
                    typeof complaint.location?.coordinates?.longitude === "number" && (
                      <>
                        {" · "}
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${complaint.location.coordinates.latitude}&mlon=${complaint.location.coordinates.longitude}#map=16/${complaint.location.coordinates.latitude}/${complaint.location.coordinates.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            color: "#5c49e6",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          Open Map ({complaint.location.coordinates.latitude.toFixed(4)},{" "}
                          {complaint.location.coordinates.longitude.toFixed(4)}){" "}
                          <ExternalLink size={12} />
                        </a>
                      </>
                    )}
                </strong>
              </div>
            </div>
          </section>

          {/* Section 4: AI Analysis (Advisory Only) */}
          <section className="admin-modal-section">
            <div className="admin-modal-section-head">
              <div>
                <h4>
                  <Sparkles size={15} /> 4. AI Analysis (Advisory Suggestions Only)
                </h4>
                <small style={{ color: "#5e5673" }}>
                  AI suggestions never automatically approve or reassign complaints. Confirm or override below.
                </small>
              </div>
              {!isClosed && (
                <button
                  type="button"
                  className="admin-secondary-btn admin-btn-sm"
                  onClick={runAiRecommendation}
                  disabled={aiBusy}
                >
                  {aiBusy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                  {aiBusy ? "Running Check..." : "Run AI & Duplicate Check"}
                </button>
              )}
            </div>

            {aiError && (
              <div className="admin-message admin-error" style={{ marginTop: 10 }}>
                <AlertCircle size={15} /> {aiError}
              </div>
            )}

            {complaint.aiMetadata?.aiAnalyzed && !aiReport && (
              <div className="ai-assist-panel" style={{ marginTop: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 12.5, color: "#3d2c8d" }}>
                    Recorded AI Triage Summary (Advised During Filing / Review)
                  </strong>
                  <span className="ai-badge-chip">
                    Source: {complaint.aiMetadata.provider === "gemini" ? "Google Gemini AI" : complaint.aiMetadata.provider || "AI"} ·{" "}
                    {complaint.aiMetadata.model || "Model verified"}
                  </span>
                </div>
                <div className="ai-result-grid" style={{ marginTop: 10 }}>
                  <div className="ai-result-item">
                    <small>
                      AI Suggested Category{" "}
                      {typeof complaint.aiMetadata.categoryConfidence === "number"
                        ? `(${Math.round(complaint.aiMetadata.categoryConfidence * 100)}% confidence)`
                        : ""}
                    </small>
                    <strong>{complaint.aiMetadata.suggestedCategory || "—"}</strong>
                    {complaint.aiMetadata.categoryReason && (
                      <span>{complaint.aiMetadata.categoryReason}</span>
                    )}
                    <span style={{ fontWeight: 700, color: "#2b1e68" }}>
                      Human / Admin Current Category: {complaint.category}
                      {complaint.aiMetadata.citizenOverrodeCategory ? " (Overridden)" : " (Matched)"}
                    </span>
                  </div>
                  <div className="ai-result-item">
                    <small>
                      AI Recommended Department{" "}
                      {typeof complaint.aiMetadata.departmentConfidence === "number"
                        ? `(${Math.round(complaint.aiMetadata.departmentConfidence * 100)}% confidence)`
                        : ""}
                    </small>
                    <strong>{complaint.aiMetadata.recommendedDepartment || "—"}</strong>
                    {complaint.aiMetadata.departmentReason && (
                      <span>{complaint.aiMetadata.departmentReason}</span>
                    )}
                    <span style={{ fontWeight: 700, color: "#2b1e68" }}>
                      Current Assigned Department: {complaint.assignedDepartment}
                      {complaint.aiMetadata.citizenOverrodeDepartment ? " (Overridden)" : " (Matched)"}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {aiReport && (
              <div className="ai-assist-panel" style={{ marginTop: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 12.5, color: "#3d2c8d" }}>
                    Live Triage &amp; Similarity Result
                  </strong>
                  <span className={`ai-badge-chip ${aiReport.ai?.available ? "" : "warn"}`}>
                    Source:{" "}
                    {aiReport.ai?.available
                      ? `Google Gemini AI (${aiReport.ai.model || "gemini"})`
                      : "Deterministic Fallback (Keyword & Location Only)"}
                  </span>
                </div>

                {!aiReport.ai?.available ? (
                  <div className="admin-message admin-error" style={{ margin: "10px 0 0" }}>
                    <AlertCircle size={15} />
                    <span>
                      {aiReport.ai?.message ||
                        "Gemini AI is unavailable right now. Review details manually and select category/department below."}
                    </span>
                  </div>
                ) : (
                  <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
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
                        <span style={{ fontWeight: 700, color: "#2b1e68" }}>
                          Currently Selected: {complaint.category}
                        </span>
                      </div>
                      <div className="ai-result-item">
                        <small>
                          Recommended Active Department (
                          {typeof aiReport.ai.departmentConfidence === "number"
                            ? `${Math.round(aiReport.ai.departmentConfidence * 100)}% confidence`
                            : "Suggested"}
                          )
                        </small>
                        <strong>{aiReport.ai.recommendedDepartment}</strong>
                        <span>{aiReport.ai.departmentReason}</span>
                        <span style={{ fontWeight: 700, color: "#2b1e68" }}>
                          Currently Assigned: {complaint.assignedDepartment}
                        </span>
                      </div>
                    </div>
                    {!isClosed && (
                      <div>
                        <button
                          type="button"
                          className="admin-primary-btn admin-btn-sm"
                          onClick={applyAiSuggestions}
                        >
                          Pre-fill {canVerify ? "Verify" : "Assign"} Form with AI Suggestions
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {aiReport.duplicateCheck?.potentialDuplicates?.length > 0 ? (
                  <div className="ai-dup-box">
                    <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                      <AlertTriangle size={14} /> Similar Existing Complaints Found (
                      {aiReport.duplicateCheck.detectionMethod === "ai_semantic_plus_text_geo"
                        ? "Gemini Semantic + Location Check"
                        : "Deterministic Keyword & Location Check"}
                      )
                    </strong>
                    {aiReport.duplicateCheck.potentialDuplicates.map((dup) => (
                      <div key={dup.complaintId} className="ai-dup-item">
                        <div>
                          <strong>{dup.complaintId}</strong> · {dup.title} ({dup.status})
                        </div>
                        <div style={{ fontSize: 12, color: "#4a4359", marginTop: 2 }}>
                          {dup.explanation || "Similar issue reported in this civic area."}
                          {dup.assignedDepartment ? ` · Dept: ${dup.assignedDepartment}` : ""}
                          {dup.distanceKm !== null && dup.distanceKm !== undefined
                            ? ` · ~${dup.distanceKm} km away`
                            : ""}
                          {dup.similarityScore != null
                            ? ` · ${Math.round(dup.similarityScore * 100)}% similarity`
                            : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: "#4a4359", marginTop: 8 }}>
                    No similar open or recent complaints found nearby (
                    {aiReport.duplicateCheck?.detectionMethod === "ai_semantic_plus_text_geo"
                      ? "Gemini Semantic + Location Check"
                      : "Deterministic Keyword & Location Check"}
                    ).
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Section 5 & Section 6: Department Assignment + Priority & SLA */}
          <div className="admin-grid-2" style={{ marginTop: 0 }}>
            <section className="admin-modal-section">
              <div className="admin-modal-section-head">
                <h4>
                  <Building2 size={15} /> 5. Department Assignment
                </h4>
              </div>
              <div className="admin-detail-grid" style={{ gridTemplateColumns: "1fr" }}>
                <div>
                  <small>Assigned Department</small>
                  <strong>{complaint.assignedDepartment || "Not assigned"}</strong>
                </div>
                <div>
                  <small>Assigned Officer / Authority</small>
                  <strong>
                    {complaint.assignedOfficer
                      ? `${complaint.assignedOfficer.name} (${formatRoleLabel(
                          complaint.assignedOfficer.role
                        )} · ${complaint.assignedOfficer.administrativeArea || "Assigned Zone"})`
                      : "Unassigned — awaiting officer dispatch"}
                  </strong>
                </div>
              </div>
            </section>

            <section className="admin-modal-section">
              <div className="admin-modal-section-head">
                <h4>
                  <Clock size={15} /> 6. Priority and SLA
                </h4>
              </div>
              <div className="admin-detail-grid" style={{ gridTemplateColumns: "1fr" }}>
                <div>
                  <small>Priority Level</small>
                  <strong>{complaint.priority || "Medium"}</strong>
                </div>
                <div>
                  <small>SLA Deadline &amp; Remaining Time</small>
                  <strong
                    style={{
                      color:
                        slaSummary.state === "overdue"
                          ? "#b93333"
                          : slaSummary.state === "due_soon"
                            ? "#a76008"
                            : "inherit",
                    }}
                  >
                    Due: {formatDate(complaint.dueDate)} · {slaSummary.label}
                  </strong>
                </div>
              </div>
            </section>
          </div>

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
              <strong style={{ fontSize: 12.5, display: "flex", alignItems: "center", gap: 6 }}>
                <Star size={14} color="#d99b00" fill="#d99b00" />
                Citizen Feedback: {complaint.citizenRating}/5 Stars (
                {complaint.verification?.citizenDecision || "reviewed"})
              </strong>
              {complaint.citizenReview && (
                <p style={{ margin: 0, fontSize: 12.5, color: "#4a4359" }}>
                  {complaint.citizenReview}
                </p>
              )}
            </div>
          )}

          {/* Section 7: Administrative Actions */}
          {!isClosed && (
            <section className="admin-action-box">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <strong style={{ fontSize: 13 }}>7. Administrative Actions</strong>
                <span style={{ fontSize: 12, color: "#5e5673" }}>
                  Next recommended step: <strong>{recommendedNext.label}</strong>
                </span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {canVerify && (
                  <button
                    className="admin-success-btn"
                    onClick={() => setActionPanel(actionPanel === "verify" ? "" : "verify")}
                  >
                    <CheckCircle2 size={14} /> Verify Complaint
                  </button>
                )}
                <button
                  className="admin-primary-btn admin-btn-sm"
                  onClick={() => setActionPanel(actionPanel === "assign" ? "" : "assign")}
                >
                  <UserCheck size={14} />{" "}
                  {complaint.assignedOfficer ? "Reassign Department / Officer" : "Assign Department"}
                </button>
                <button
                  className="admin-secondary-btn admin-btn-sm"
                  onClick={() => setActionPanel(actionPanel === "priority" ? "" : "priority")}
                >
                  <SlidersHorizontal size={14} /> Change Priority &amp; SLA
                </button>
                <button
                  className="admin-danger-btn"
                  onClick={() => setActionPanel(actionPanel === "escalate" ? "" : "escalate")}
                >
                  <ArrowUpRight size={14} /> Escalate Case
                </button>
                <button
                  className="admin-danger-btn"
                  onClick={() => setActionPanel(actionPanel === "reject" ? "" : "reject")}
                >
                  <XCircle size={14} /> Reject Complaint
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
                    placeholder="Optional verification notes explaining your decision..."
                    value={verifyForm.remarks}
                    onChange={(e) => setVerifyForm({ ...verifyForm, remarks: e.target.value })}
                  />
                  <div>
                    <button type="submit" className="admin-success-btn" disabled={busy}>
                      {busy ? "Verifying..." : "Confirm Verification & Approval"}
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
                      aria-label="Assign department"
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
                      aria-label="Assign authority"
                      value={assignForm.officerId}
                      onChange={(e) => setAssignForm({ ...assignForm, officerId: e.target.value })}
                    >
                      <option value="">Select Authority (Optional)</option>
                      {activeAuthorities.map((a) => (
                        <option key={a._id} value={a._id}>
                          {a.name} ({formatRoleLabel(a.role)} · {a.department} · {a.administrativeArea})
                        </option>
                      ))}
                    </select>
                    <select
                      className="admin-select"
                      aria-label="Assignment priority"
                      value={assignForm.priority}
                      onChange={(e) => setAssignForm({ ...assignForm, priority: e.target.value })}
                    >
                      <option value="Low">Low Priority</option>
                      <option value="Medium">Medium Priority</option>
                      <option value="High">High Priority</option>
                      <option value="Critical">Critical Priority</option>
                    </select>
                    <input
                      type="date"
                      className="admin-input"
                      aria-label="SLA due date"
                      value={assignForm.dueDate}
                      onChange={(e) => setAssignForm({ ...assignForm, dueDate: e.target.value })}
                    />
                  </div>
                  <input
                    className="admin-input"
                    placeholder="Assignment note for the department/officer (optional)..."
                    value={assignForm.remarks}
                    onChange={(e) => setAssignForm({ ...assignForm, remarks: e.target.value })}
                  />
                  <div>
                    <button type="submit" className="admin-primary-btn admin-btn-sm" disabled={busy}>
                      {busy ? "Saving..." : "Confirm Department & Officer Assignment"}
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
                    aria-label="Priority level"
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
                    aria-label="Target due date"
                    value={priorityForm.dueDate}
                    onChange={(e) => setPriorityForm({ ...priorityForm, dueDate: e.target.value })}
                  />
                  <button type="submit" className="admin-primary-btn admin-btn-sm" disabled={busy}>
                    {busy ? "Updating..." : "Save Priority & SLA Deadline"}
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
                    placeholder="Explain why this complaint requires urgent escalation (at least 5 characters)..."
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
                    if (!window.confirm("Reject this complaint permanently? Citizens will see your reason.")) return;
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
                    placeholder="Provide a clear reason for rejecting this complaint (at least 5 characters)..."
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
            </section>
          )}

          {/* Section 8: Status Timeline */}
          <section className="admin-modal-section">
            <div className="admin-modal-section-head">
              <h4>8. Status Timeline</h4>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[...(complaint.timeline || [])].reverse().map((ev, idx) => (
                <div className="admin-timeline-item" key={ev._id || idx}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4, flexWrap: "wrap", gap: 6 }}>
                    <strong>
                      {formatReadableActivityAction(ev.action)} · {formatRoleLabel(ev.performedByRole)}
                    </strong>
                    <span style={{ color: "#6f6785" }}>{formatDateTime(ev.createdAt)}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "#4a4359" }}>{ev.description}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default AdminComplaintModal;
