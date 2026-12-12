import { useState, useEffect, useCallback } from "react";
import {
  ShieldCheck,
  LayoutDashboard,
  FileText,
  Users,
  UserPlus,
  Building2,
  Settings,
  LogOut,
  Menu,
  X,
  Mail,
  MapPin,
  Phone,
  Send,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Search,
  RefreshCw,
  Trash2,
  KeyRound,
  Bell,
  BarChart3,
  SlidersHorizontal,
  AlertTriangle,
  Clock,
  Gift,
} from "lucide-react";

import API from "./api/axios";
import "./AdminDashboard.css";
import AdminComplaintModal from "./components/admin/AdminComplaintModal";
import AdminAuthoritySection from "./components/admin/AdminAuthoritySection";
import AdminContactsSection from "./components/admin/AdminContactsSection";
import AdminDepartmentSection from "./components/admin/AdminDepartmentSection";
import AdminVouchersSection from "./components/admin/AdminVouchersSection";
import ReportsAnalyticsPanel from "./components/ReportsAnalyticsPanel";
import {
  NotificationBellButton,
  NotificationCenterPanel,
  NotificationPreferencesCard,
} from "./components/NotificationWidgets";
import { useUnreadNotifications } from "./hooks/useUnreadNotifications";
import {
  formatDate,
  formatDateTime,
  formatReadableActivityAction,
  formatRemainingSla,
  formatRoleLabel,
  getAdminRecommendedAction,
  isComplaintOverdue,
} from "./utils/complaintFormat";

const CATEGORIES = [
  "All",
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

function AdminDashboard({ user, onLogout, onUserUpdate }) {
  const [activePage, setActivePage] = useState("Overview");
  const [authorityTab, setAuthorityTab] = useState("directory");
  const [slaTab, setSlaTab] = useState("overdue");
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { unreadCount, setUnreadCount } = useUnreadNotifications();

  // Invite Authority state (existing working flow preserved & enhanced)
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    role: "field_officer",
    department: "",
    administrativeArea: "",
    reportsTo: "",
  });

  // Invites list state
  const [invites, setInvites] = useState([]);
  const [inviteStatusFilter, setInviteStatusFilter] = useState("pending");
  const [inviteBusyId, setInviteBusyId] = useState(null);
  const [inviteActionMsg, setInviteActionMsg] = useState({ type: "", text: "" });

  // Overview & lookup state
  const [overview, setOverview] = useState(null);
  const [fallbackActionQueue, setFallbackActionQueue] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [authoritiesList, setAuthoritiesList] = useState([]);
  const [supervisors, setSupervisors] = useState([]);

  // Complaint Management state
  const [complaints, setComplaints] = useState([]);
  const [complaintPagination, setComplaintPagination] = useState({
    page: 1,
    totalPages: 1,
    total: 0,
  });
  const [complaintFilters, setComplaintFilters] = useState({
    search: "",
    status: "All",
    category: "All",
    department: "All",
    administrativeArea: "",
    assignedOfficer: "All",
    priority: "All",
    overdue: false,
    dueSoon: false,
    pendingVerification: false,
    awaitingAssignment: false,
    dateFrom: "",
    dateTo: "",
    sortBy: "newest",
    page: 1,
  });
  const [complaintsLoading, setComplaintsLoading] = useState(false);
  const [complaintsError, setComplaintsError] = useState("");
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [modalInitialPanel, setModalInitialPanel] = useState("");

  // Settings / Admin Profile & Password state
  const [profileForm, setProfileForm] = useState({
    name: user?.name || "",
    phone: user?.phone || "",
  });
  const [profileMsg, setProfileMsg] = useState({ type: "", text: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [passwordMsg, setPasswordMsg] = useState({ type: "", text: "" });
  const [savingPassword, setSavingPassword] = useState(false);

  const navigation = [
    { label: "Overview", icon: LayoutDashboard },
    { label: "Complaints", icon: FileText },
    { label: "Authorities", icon: Users },
    { label: "Departments", icon: Building2 },
    { label: "Reports & Analytics", icon: BarChart3 },
    { label: "Reward Vouchers", icon: Gift },
    { label: "Notifications", icon: Bell },
    { label: "Settings", icon: Settings },
  ];

  const loadOverview = useCallback(async () => {
    try {
      const ovRes = await API.get("/admin/overview");
      const data = ovRes.data;
      setOverview(data);

      const s = data?.stats || {};
      const expectedAttentionCount =
        (s.pendingVerificationCount ?? s.pendingComplaints ?? 0) +
        (s.awaitingAssignmentCount ?? 0) +
        (s.overdueComplaints ?? 0) +
        (s.escalatedComplaints ?? 0);

      if (
        expectedAttentionCount > 0 &&
        (!Array.isArray(data?.actionRequiredQueue) ||
          data.actionRequiredQueue.length === 0)
      ) {
        const [pendRes, escRes, ovdRes] = await Promise.all([
          API.get("/admin/complaints", { params: { pendingVerification: "true", limit: 6 } }),
          API.get("/admin/complaints", { params: { status: "Escalated", limit: 6 } }),
          API.get("/admin/complaints", { params: { overdue: "true", limit: 6 } }),
        ]);
        const merged = new Map();
        [
          ...(escRes.data?.complaints || []),
          ...(ovdRes.data?.complaints || []),
          ...(pendRes.data?.complaints || []),
        ].forEach((c) => {
          if (c && !merged.has(c._id)) merged.set(c._id, c);
        });
        setFallbackActionQueue(Array.from(merged.values()).slice(0, 12));
      } else {
        setFallbackActionQueue([]);
      }
    } catch {
      // Handled silently on background preload
    }
  }, []);

  const loadLookups = useCallback(async () => {
    try {
      const [deptRes, supRes, authRes] = await Promise.all([
        API.get("/admin/departments"),
        API.get("/admin/authorities/supervisors"),
        API.get("/admin/authorities", { params: { limit: 50 } }),
      ]);
      setDepartments(deptRes.data.departments || []);
      setSupervisors(supRes.data.supervisors || []);
      setAuthoritiesList(authRes.data.authorities || []);
    } catch {
      // Handled gracefully
    }
  }, []);

  const loadInvites = useCallback(
    async (statusOverride) => {
      const status = statusOverride || inviteStatusFilter;
      try {
        const res = await API.get("/authority-invites", { params: { status } });
        setInvites(res.data.invites || []);
      } catch {
        setInvites([]);
      }
    },
    [inviteStatusFilter]
  );

  const loadComplaints = useCallback(
    async (custom) => {
      const active = custom || complaintFilters;
      setComplaintsError("");
      try {
        setComplaintsLoading(true);
        const params = { page: active.page, limit: 12, sortBy: active.sortBy };
        if (active.search.trim()) params.search = active.search.trim();
        if (active.status !== "All") params.status = active.status;
        if (active.category !== "All") params.category = active.category;
        if (active.department !== "All") params.department = active.department;
        if (active.administrativeArea.trim()) {
          params.administrativeArea = active.administrativeArea.trim();
        }
        if (active.assignedOfficer !== "All") {
          params.assignedOfficer = active.assignedOfficer;
        }
        if (active.priority !== "All") params.priority = active.priority;
        if (active.overdue) params.overdue = "true";
        if (active.dueSoon) params.dueSoon = "true";
        if (active.pendingVerification) params.pendingVerification = "true";
        if (active.awaitingAssignment) params.awaitingAssignment = "true";
        if (active.dateFrom) params.dateFrom = active.dateFrom;
        if (active.dateTo) params.dateTo = active.dateTo;

        const res = await API.get("/admin/complaints", { params });
        setComplaints(res.data.complaints || []);
        setComplaintPagination(
          res.data.pagination || { page: 1, totalPages: 1, total: 0 }
        );
      } catch (err) {
        setComplaintsError(
          err.response?.data?.message || "Unable to load complaints."
        );
      } finally {
        setComplaintsLoading(false);
      }
    },
    [complaintFilters]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      loadOverview();
      loadLookups();
    }, 0);
    return () => clearTimeout(t);
  }, [loadOverview, loadLookups]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (activePage === "Complaints") loadComplaints();
      if (activePage === "Authorities") loadInvites();
      if (activePage === "Overview") loadOverview();
    }, 0);
    return () => clearTimeout(t);
  }, [activePage]); // eslint-disable-line react-hooks/exhaustive-deps

  const normalizePageName = (page) => {
    const map = {
      "Complaint Management": "Complaints",
      "Authority Management": "Authorities",
      "Invite Authority": "Authorities",
      "Department Management": "Departments",
    };
    return map[page] || page || "Overview";
  };

  const selectPage = (page, subTab) => {
    const target = normalizePageName(page);
    if (page === "Invite Authority") {
      setAuthorityTab("invite");
    } else if (subTab && target === "Authorities") {
      setAuthorityTab(subTab);
    }
    setActivePage(target);
    setSidebarOpen(false);
    setError("");
    setSuccess("");
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((previous) => ({ ...previous, [name]: value }));
  };

  const handleInvite = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    try {
      setLoading(true);
      const response = await API.post("/authority-invites", formData);
      setSuccess(response.data.message || "Invitation sent successfully.");
      setFormData({
        name: "",
        email: "",
        phone: "",
        role: "field_officer",
        department: "",
        administrativeArea: "",
        reportsTo: "",
      });
      await Promise.all([loadInvites(), loadOverview()]);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to send authority invitation. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const clearForm = () => {
    setFormData({
      name: "",
      email: "",
      phone: "",
      role: "field_officer",
      department: "",
      administrativeArea: "",
      reportsTo: "",
    });
    setError("");
    setSuccess("");
  };

  const handleResendInvite = async (invite) => {
    setInviteActionMsg({ type: "", text: "" });
    try {
      setInviteBusyId(invite._id);
      const res = await API.post(`/authority-invites/${invite._id}/resend`);
      setInviteActionMsg({ type: "success", text: res.data.message });
      await loadInvites();
    } catch (err) {
      setInviteActionMsg({
        type: "error",
        text: err.response?.data?.message || "Unable to resend invitation.",
      });
    } finally {
      setInviteBusyId(null);
    }
  };

  const handleRevokeInvite = async (invite) => {
    if (!window.confirm(`Revoke invitation for ${invite.email}?`)) return;
    setInviteActionMsg({ type: "", text: "" });
    try {
      setInviteBusyId(invite._id);
      const res = await API.delete(`/authority-invites/${invite._id}`);
      setInviteActionMsg({ type: "success", text: res.data.message });
      await Promise.all([loadInvites(), loadOverview()]);
    } catch (err) {
      setInviteActionMsg({
        type: "error",
        text: err.response?.data?.message || "Unable to revoke invitation.",
      });
    } finally {
      setInviteBusyId(null);
    }
  };

  const openComplaintDetail = async (id, initialPanel = "") => {
    try {
      const res = await API.get(`/admin/complaints/${id}`);
      setModalInitialPanel(initialPanel || "");
      setSelectedComplaint(res.data.complaint);
    } catch (err) {
      setComplaintsError(
        err.response?.data?.message || "Unable to load complaint details."
      );
    }
  };

  const openFilteredComplaints = (overrides = {}) => {
    const next = {
      search: "",
      status: "All",
      category: "All",
      department: "All",
      administrativeArea: "",
      assignedOfficer: "All",
      priority: "All",
      overdue: false,
      dueSoon: false,
      pendingVerification: false,
      awaitingAssignment: false,
      dateFrom: "",
      dateTo: "",
      sortBy: "newest",
      page: 1,
      ...overrides,
    };
    setComplaintFilters(next);
    selectPage("Complaints");
    loadComplaints(next);
  };

  const handleAdminProfileSave = async (e) => {
    e.preventDefault();
    setProfileMsg({ type: "", text: "" });
    try {
      setSavingProfile(true);
      const res = await API.put("/auth/profile", profileForm);
      setProfileMsg({ type: "success", text: res.data.message });
      if (onUserUpdate && res.data.user) onUserUpdate(res.data.user);
    } catch (err) {
      setProfileMsg({
        type: "error",
        text: err.response?.data?.message || "Unable to update profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAdminPasswordChange = async (e) => {
    e.preventDefault();
    setPasswordMsg({ type: "", text: "" });
    if (passwordForm.newPassword.length < 8) {
      setPasswordMsg({ type: "error", text: "New password must be at least 8 characters." });
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordMsg({ type: "error", text: "New passwords do not match." });
      return;
    }
    try {
      setSavingPassword(true);
      const res = await API.put("/auth/change-password", {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordMsg({ type: "success", text: res.data.message });
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPasswordMsg({
        type: "error",
        text: err.response?.data?.message || "Unable to update password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const filteredSupervisors = supervisors.filter((s) => {
    if (formData.role === "district_authority") {
      return s.role === "admin";
    }
    if (formData.role === "senior_officer") {
      return ["district_authority", "admin"].includes(s.role);
    }
    return ["senior_officer", "district_authority", "admin"].includes(s.role);
  });

  const stats = overview?.stats || {};
  const actionQueue =
    overview?.actionRequiredQueue?.length > 0
      ? overview.actionRequiredQueue
      : fallbackActionQueue;
  const slaMonitoring = overview?.slaMonitoring || {
    overdueCount: stats.overdueComplaints ?? 0,
    dueSoonCount: stats.dueSoonCount ?? 0,
    escalatedCount: stats.escalatedComplaints ?? 0,
    overdueQueue: [],
    dueSoonQueue: [],
    escalatedQueue: [],
  };

  const renderContent = () => {
    if (activePage === "Overview") {
      const activeSlaList =
        slaTab === "overdue"
          ? slaMonitoring.overdueQueue || []
          : slaTab === "dueSoon"
            ? slaMonitoring.dueSoonQueue || []
            : slaMonitoring.escalatedQueue || [];

      return (
        <>
          <section className="admin-welcome">
            <div>
              <span className="admin-eyebrow">
                <ShieldCheck size={15} />
                CIVIC GRIEVANCE WORKSPACE
              </span>

              <h2>Administration Dashboard</h2>

              <p>
                Verify incoming citizen complaints, review advisory AI recommendations,
                assign responsible departments and officers, and resolve overdue or escalated cases.
              </p>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  className="admin-primary-btn"
                  onClick={() => openFilteredComplaints({ pendingVerification: true })}
                >
                  <FileText size={17} />
                  Verify Pending ({stats.pendingVerificationCount ?? stats.pendingComplaints ?? 0})
                </button>
                <button
                  className="admin-secondary-btn"
                  onClick={() => openFilteredComplaints({ awaitingAssignment: true })}
                >
                  <Users size={17} />
                  Assign Department ({stats.awaitingAssignmentCount ?? 0})
                </button>
                <button
                  className="admin-secondary-btn"
                  onClick={() => openFilteredComplaints({ overdue: true, sortBy: "dueDate" })}
                >
                  <AlertTriangle size={17} />
                  Review Overdue ({stats.overdueComplaints ?? 0})
                </button>
              </div>
            </div>
          </section>

          <section className="admin-kpi-grid" aria-label="Platform grievance summary">
            <button
              type="button"
              className="admin-kpi-card admin-kpi-btn"
              onClick={() => openFilteredComplaints({ pendingVerification: true })}
            >
              <span>Pending Verification</span>
              <strong>{stats.pendingVerificationCount ?? stats.pendingComplaints ?? 0}</strong>
              <small>Submitted or reopened grievances awaiting admin check</small>
            </button>
            <button
              type="button"
              className="admin-kpi-card admin-kpi-btn"
              onClick={() => openFilteredComplaints({ awaitingAssignment: true })}
            >
              <span>Awaiting Department Assignment</span>
              <strong>{stats.awaitingAssignmentCount ?? 0}</strong>
              <small>Verified grievances needing officer/department dispatch</small>
            </button>
            <button
              type="button"
              className="admin-kpi-card admin-kpi-btn"
              onClick={() => openFilteredComplaints({ status: "In Progress" })}
            >
              <span>In Progress</span>
              <strong>{stats.activeInProgressCount ?? (stats.assignedComplaints ?? 0) + (stats.inProgressComplaints ?? 0)}</strong>
              <small>
                {stats.assignedComplaints ?? 0} assigned · {stats.inProgressComplaints ?? 0} active work
              </small>
            </button>
            <button
              type="button"
              className="admin-kpi-card admin-kpi-btn"
              onClick={() => openFilteredComplaints({ overdue: true, sortBy: "dueDate" })}
            >
              <span>Overdue Complaints</span>
              <strong style={{ color: (stats.overdueComplaints ?? 0) > 0 ? "#b93333" : "inherit" }}>
                {stats.overdueComplaints ?? 0}
              </strong>
              <small>Unresolved grievances past target SLA due date</small>
            </button>
            <button
              type="button"
              className="admin-kpi-card admin-kpi-btn"
              onClick={() => openFilteredComplaints({ status: "Escalated" })}
            >
              <span>Escalated Complaints</span>
              <strong style={{ color: (stats.escalatedComplaints ?? 0) > 0 ? "#b93333" : "inherit" }}>
                {stats.escalatedComplaints ?? 0}
              </strong>
              <small>Elevated cases needing priority oversight</small>
            </button>
            <button
              type="button"
              className="admin-kpi-card admin-kpi-btn"
              onClick={() => openFilteredComplaints({ status: "Resolved" })}
            >
              <span>Resolved Complaints</span>
              <strong>{stats.resolvedComplaints ?? 0}</strong>
              <small>Completed out of {stats.totalComplaints ?? 0} total submitted</small>
            </button>
          </section>

          <section className="admin-page-card" style={{ marginBottom: 20 }}>
            <div className="admin-section-heading" style={{ marginBottom: 14 }}>
              <div>
                <h3>Action Required Queue</h3>
                <p>
                  Prioritized grievances needing verification, department assignment, or escalation review.
                </p>
              </div>
              <button
                className="admin-secondary-btn admin-btn-sm"
                onClick={() => openFilteredComplaints({})}
              >
                Open All Complaints
              </button>
            </div>
            {actionQueue.length === 0 ? (
              <div className="admin-empty-state" style={{ minHeight: 150, padding: 20 }}>
                <CheckCircle2 size={30} />
                <h3>All priority actions are caught up</h3>
                <p>No pending verifications, unassigned cases, or escalations need attention right now.</p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Complaint ID &amp; Date</th>
                      <th>Complaint Title &amp; Category</th>
                      <th>Citizen Location</th>
                      <th>Suggested / Assigned Dept</th>
                      <th>Status &amp; Priority</th>
                      <th>Recommended Next Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {actionQueue.map((c) => {
                      const rec = getAdminRecommendedAction(c);
                      const suggestedDept =
                        c.aiMetadata?.recommendedDepartment &&
                        c.aiMetadata.recommendedDepartment !== c.assignedDepartment
                          ? `AI: ${c.aiMetadata.recommendedDepartment} (Assigned: ${c.assignedDepartment})`
                          : c.assignedDepartment;

                      return (
                        <tr key={c._id}>
                          <td>
                            <strong>{c.complaintId}</strong>
                            <div style={{ fontSize: 12, color: "#6f6785" }}>
                              {formatDate(c.createdAt)}
                            </div>
                          </td>
                          <td>
                            <strong>{c.title}</strong>
                            <div style={{ fontSize: 12, color: "#6f6785" }}>{c.category}</div>
                          </td>
                          <td>
                            <div>{c.location?.address || "Not provided"}</div>
                            {c.administrativeArea && (
                              <small style={{ color: "#6f6785" }}>{c.administrativeArea}</small>
                            )}
                          </td>
                          <td>{suggestedDept || "Unassigned"}</td>
                          <td>
                            <span className={`admin-badge ${STATUS_BADGE[c.status] || "ab-submitted"}`}>
                              {c.status}
                            </span>
                            <div style={{ fontSize: 12, color: "#5e5673", marginTop: 4 }}>
                              Priority: <strong>{c.priority || "Medium"}</strong>
                            </div>
                          </td>
                          <td>
                            <button
                              className="admin-primary-btn admin-btn-sm"
                              onClick={() => openComplaintDetail(c._id, rec.panel)}
                            >
                              {rec.label}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="admin-page-card" style={{ marginBottom: 20 }}>
            <div className="admin-section-heading" style={{ marginBottom: 14 }}>
              <div>
                <h3>SLA Monitoring</h3>
                <p>
                  Consistent tracking of overdue grievances, cases due within 24 hours, and escalated complaints.
                </p>
              </div>
              <button
                className="admin-secondary-btn admin-btn-sm"
                onClick={() =>
                  openFilteredComplaints(
                    slaTab === "overdue"
                      ? { overdue: true, sortBy: "dueDate" }
                      : slaTab === "dueSoon"
                        ? { dueSoon: true, sortBy: "dueDate" }
                        : { status: "Escalated" }
                  )
                }
              >
                Open Full List
              </button>
            </div>

            <div className="admin-sla-tabs" role="tablist" aria-label="SLA monitoring queues">
              <button
                type="button"
                role="tab"
                aria-selected={slaTab === "overdue"}
                className={`admin-sla-tab ${slaTab === "overdue" ? "active danger" : ""}`}
                onClick={() => setSlaTab("overdue")}
              >
                Overdue Complaints ({slaMonitoring.overdueCount ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={slaTab === "dueSoon"}
                className={`admin-sla-tab ${slaTab === "dueSoon" ? "active warn" : ""}`}
                onClick={() => setSlaTab("dueSoon")}
              >
                Due Soon — 24h ({slaMonitoring.dueSoonCount ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={slaTab === "escalated"}
                className={`admin-sla-tab ${slaTab === "escalated" ? "active" : ""}`}
                onClick={() => setSlaTab("escalated")}
              >
                Escalated Complaints ({slaMonitoring.escalatedCount ?? 0})
              </button>
            </div>

            {activeSlaList.length === 0 ? (
              <p style={{ fontSize: 13.5, color: "#5e5673", margin: "12px 0 0" }}>
                {slaTab === "overdue"
                  ? "No unresolved complaints are past their SLA deadline."
                  : slaTab === "dueSoon"
                    ? "No unresolved complaints are due within the next 24 hours."
                    : "No complaints are currently in Escalated status."}
              </p>
            ) : (
              <div className="admin-table-wrap" style={{ marginTop: 12 }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Complaint ID</th>
                      <th>Complaint &amp; Department</th>
                      <th>Status &amp; Priority</th>
                      <th>SLA Deadline &amp; Remaining Time</th>
                      <th>Next Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeSlaList.map((c) => {
                      const sla = formatRemainingSla(c.dueDate, c.status);
                      const rec = getAdminRecommendedAction(c);
                      return (
                        <tr key={c._id}>
                          <td><strong>{c.complaintId}</strong></td>
                          <td>
                            <strong>{c.title}</strong>
                            <div style={{ fontSize: 12, color: "#6f6785" }}>
                              {c.assignedDepartment} · {c.assignedOfficer?.name || "Unassigned"}
                            </div>
                          </td>
                          <td>
                            <span className={`admin-badge ${STATUS_BADGE[c.status] || "ab-submitted"}`}>
                              {c.status}
                            </span>
                            <div style={{ fontSize: 12, color: "#5e5673", marginTop: 4 }}>
                              {c.priority || "Medium"} Priority
                            </div>
                          </td>
                          <td>
                            <div
                              style={{
                                fontWeight: 700,
                                color:
                                  sla.state === "overdue"
                                    ? "#b93333"
                                    : sla.state === "due_soon"
                                      ? "#a76008"
                                      : "#3d3552",
                              }}
                            >
                              <Clock size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
                              {sla.label}
                            </div>
                            <small style={{ color: "#6f6785" }}>Due: {formatDate(c.dueDate)}</small>
                          </td>
                          <td>
                            <button
                              className="admin-secondary-btn admin-btn-sm"
                              onClick={() => openComplaintDetail(c._id, rec.panel)}
                            >
                              {rec.label}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="admin-grid-2">
            <section className="admin-page-card">
              <div className="admin-section-heading" style={{ marginBottom: 14 }}>
                <div>
                  <h3>Complaint Status Distribution</h3>
                  <p>Live distribution across workflow stages.</p>
                </div>
              </div>
              {!(overview?.statusDistribution?.length) ? (
                <p style={{ fontSize: 12, color: "#89839b" }}>No complaints recorded yet.</p>
              ) : (
                overview.statusDistribution.map((row) => (
                  <div className="admin-bar-row" key={row._id}>
                    <div className="admin-bar-label">
                      <span>{row._id}</span>
                      <span>{row.count}</span>
                    </div>
                    <div className="admin-bar-track">
                      <div
                        className="admin-bar-fill"
                        style={{
                          width: `${stats.totalComplaints ? (row.count / stats.totalComplaints) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </section>

            <section className="admin-page-card">
              <div className="admin-section-heading" style={{ marginBottom: 14 }}>
                <div>
                  <h3>Department-Wise Distribution</h3>
                  <p>Grievance load and resolutions by department.</p>
                </div>
              </div>
              {!(overview?.departmentDistribution?.length) ? (
                <p style={{ fontSize: 12, color: "#89839b" }}>No department records yet.</p>
              ) : (
                overview.departmentDistribution.map((row) => (
                  <div className="admin-bar-row" key={row._id || "Unassigned"}>
                    <div className="admin-bar-label">
                      <span>{row._id || "Unassigned"}</span>
                      <span>{row.total} ({row.resolved} resolved)</span>
                    </div>
                    <div className="admin-bar-track">
                      <div
                        className="admin-bar-fill"
                        style={{
                          width: `${stats.totalComplaints ? (row.total / stats.totalComplaints) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </section>
          </div>

          <div className="admin-grid-2">
            <section className="admin-page-card">
              <div className="admin-section-heading" style={{ marginBottom: 14 }}>
                <div>
                  <h3>Recent Complaints</h3>
                  <p>Latest citizen submissions across the platform.</p>
                </div>
                <button
                  className="admin-secondary-btn admin-btn-sm"
                  onClick={() => selectPage("Complaints")}
                >
                  View All
                </button>
              </div>
              {!(overview?.recentComplaints?.length) ? (
                <p style={{ fontSize: 12, color: "#89839b" }}>No complaints yet.</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Issue</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.recentComplaints.map((c) => (
                        <tr key={c._id}>
                          <td><strong>{c.complaintId}</strong></td>
                          <td>
                            <div>{c.title}</div>
                            <small style={{ color: "#89839b" }}>{c.assignedDepartment}</small>
                          </td>
                          <td>
                            <span className={`admin-badge ${STATUS_BADGE[c.status] || "ab-submitted"}`}>
                              {c.status}
                            </span>
                          </td>
                          <td>
                            <button
                              className="admin-secondary-btn admin-btn-sm"
                              onClick={() => openComplaintDetail(c._id)}
                            >
                              Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="admin-page-card">
              <div className="admin-section-heading" style={{ marginBottom: 14 }}>
                <div>
                  <h3>Recent Authority Activity</h3>
                  <p>Who did what, on which complaint, and when it occurred.</p>
                </div>
              </div>
              {!(overview?.recentAuthorityActivity?.length) ? (
                <p style={{ fontSize: 13, color: "#6f6785" }}>No authority activity recorded yet.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  {overview.recentAuthorityActivity.map((act, idx) => (
                    <div className="admin-timeline-item" key={`${act.complaintId}-${idx}`}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5, marginBottom: 4 }}>
                        <strong>
                          {act.actorName || formatRoleLabel(act.performedByRole)} ·{" "}
                          <span style={{ color: "#5c49e6" }}>
                            {formatReadableActivityAction(act.action)}
                          </span>
                        </strong>
                        <span style={{ color: "#6f6785", fontSize: 12 }}>
                          {formatDateTime(act.createdAt)}
                        </span>
                      </div>
                      <p style={{ margin: "0 0 6px", fontSize: 12.5, color: "#4a4359" }}>
                        {act.complaintId} ({act.title}) — {act.description}
                      </p>
                      {act.complaintObjectId && (
                        <button
                          type="button"
                          className="admin-secondary-btn admin-btn-sm"
                          style={{ minHeight: 30, padding: "0 10px", fontSize: 11.5 }}
                          onClick={() => openComplaintDetail(act.complaintObjectId)}
                        >
                          Inspect Complaint
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      );
    }

    if (activePage === "Complaints") {
      return (
        <section className="admin-page-card">
          <div className="admin-section-heading">
            <div>
              <h3>Complaint Management</h3>
              <p>
                Verify submissions, confirm category &amp; AI routing, assign departments, and monitor SLA resolution.
              </p>
            </div>
            {(complaintFilters.overdue ||
              complaintFilters.dueSoon ||
              complaintFilters.pendingVerification ||
              complaintFilters.awaitingAssignment ||
              complaintFilters.status !== "All" ||
              complaintFilters.department !== "All" ||
              complaintFilters.search) && (
              <button
                type="button"
                className="admin-secondary-btn admin-btn-sm"
                onClick={() => openFilteredComplaints({})}
              >
                Clear All Filters
              </button>
            )}
          </div>

          <div className="admin-workflow-guide">
            <strong>Complaint Workflow:</strong> 1. Citizen submits &rarr; 2. Admin verifies details &amp; confirms category &rarr; 3. Admin assigns department/officer &amp; SLA &rarr; 4. Officer resolves &amp; closes.
          </div>

          {complaintsError && (
            <div className="admin-message admin-error" style={{ marginBottom: 14 }}>
              <AlertCircle size={16} /> {complaintsError}
            </div>
          )}

          <div className="admin-filters-bar">
            <div className="admin-search-box">
              <Search size={15} />
              <input
                placeholder="Search complaint ID, title, or location..."
                aria-label="Search complaint ID, title, or location"
                value={complaintFilters.search}
                onChange={(e) =>
                  setComplaintFilters({ ...complaintFilters, search: e.target.value, page: 1 })
                }
              />
            </div>

            <select
              className="admin-select"
              aria-label="Filter complaints by status"
              value={complaintFilters.status}
              onChange={(e) =>
                setComplaintFilters({ ...complaintFilters, status: e.target.value, page: 1 })
              }
            >
              <option value="All">All Statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Under Verification">Under Verification</option>
              <option value="Verified">Verified</option>
              <option value="Assigned">Assigned</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolution Submitted">Resolution Submitted</option>
              <option value="Reopened">Reopened</option>
              <option value="Escalated">Escalated</option>
              <option value="Resolved">Resolved</option>
              <option value="Rejected">Rejected</option>
            </select>

            <select
              className="admin-select"
              aria-label="Filter complaints by department"
              value={complaintFilters.department}
              onChange={(e) =>
                setComplaintFilters({ ...complaintFilters, department: e.target.value, page: 1 })
              }
            >
              <option value="All">All Departments</option>
              {departments.map((d) => (
                <option key={d._id} value={d.name}>{d.name}</option>
              ))}
            </select>

            <label className="admin-check-chip">
              <input
                type="checkbox"
                checked={complaintFilters.overdue}
                onChange={(e) =>
                  setComplaintFilters({ ...complaintFilters, overdue: e.target.checked, page: 1 })
                }
              />
              Overdue Only
            </label>

            <button
              type="button"
              className="admin-secondary-btn admin-btn-sm"
              onClick={() => setShowMoreFilters((prev) => !prev)}
            >
              <SlidersHorizontal size={14} />
              {showMoreFilters ? "Hide Filters" : "More Filters"}
            </button>

            <button
              type="button"
              className="admin-primary-btn admin-btn-sm"
              onClick={() => loadComplaints({ ...complaintFilters, page: 1 })}
            >
              Apply Filters
            </button>
          </div>

          {showMoreFilters && (
            <div className="admin-more-filters">
              <select
                className="admin-select"
                aria-label="Filter complaints by category"
                value={complaintFilters.category}
                onChange={(e) =>
                  setComplaintFilters({ ...complaintFilters, category: e.target.value, page: 1 })
                }
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat === "All" ? "All Categories" : cat}</option>
                ))}
              </select>

              <input
                className="admin-input"
                aria-label="Filter complaints by administrative area"
                style={{ minWidth: 145, flex: "1 1 145px" }}
                placeholder="Administrative area..."
                value={complaintFilters.administrativeArea}
                onChange={(e) =>
                  setComplaintFilters({
                    ...complaintFilters,
                    administrativeArea: e.target.value,
                    page: 1,
                  })
                }
              />

              <select
                className="admin-select"
                aria-label="Filter complaints by assigned authority"
                value={complaintFilters.assignedOfficer}
                onChange={(e) =>
                  setComplaintFilters({
                    ...complaintFilters,
                    assignedOfficer: e.target.value,
                    page: 1,
                  })
                }
              >
                <option value="All">All Authorities</option>
                <option value="unassigned">Unassigned Only</option>
                {authoritiesList.map((a) => (
                  <option key={a._id} value={a._id}>{a.name}</option>
                ))}
              </select>

              <select
                className="admin-select"
                aria-label="Filter complaints by priority"
                value={complaintFilters.priority}
                onChange={(e) =>
                  setComplaintFilters({ ...complaintFilters, priority: e.target.value, page: 1 })
                }
              >
                <option value="All">All Priorities</option>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>

              <input
                type="date"
                className="admin-input"
                aria-label="Date from"
                value={complaintFilters.dateFrom}
                onChange={(e) =>
                  setComplaintFilters({ ...complaintFilters, dateFrom: e.target.value, page: 1 })
                }
              />
              <input
                type="date"
                className="admin-input"
                aria-label="Date to"
                value={complaintFilters.dateTo}
                onChange={(e) =>
                  setComplaintFilters({ ...complaintFilters, dateTo: e.target.value, page: 1 })
                }
              />

              <select
                className="admin-select"
                aria-label="Sort complaints"
                value={complaintFilters.sortBy}
                onChange={(e) =>
                  setComplaintFilters({ ...complaintFilters, sortBy: e.target.value, page: 1 })
                }
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="dueDate">Due Date</option>
                <option value="updated">Recently Updated</option>
              </select>
            </div>
          )}

          {complaintsLoading ? (
            <div className="admin-empty-state"><p>Loading complaints...</p></div>
          ) : complaints.length === 0 ? (
            <div className="admin-empty-state">
              <FileText size={35} />
              <h3>No complaints match filters</h3>
              <p>Try clearing filters or wait for citizen submissions.</p>
            </div>
          ) : (
            <>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Complaint</th>
                      <th>Citizen</th>
                      <th>Department & Officer</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th>Due Date</th>
                      <th>Manage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {complaints.map((c) => {
                      const rec = getAdminRecommendedAction(c);
                      const sla = formatRemainingSla(c.dueDate, c.status);
                      return (
                      <tr key={c._id}>
                        <td><strong>{c.complaintId}</strong></td>
                        <td>
                          <strong>{c.title}</strong>
                          <div style={{ fontSize: 12, color: "#6f6785" }}>
                            {c.category} · {c.location?.address}
                          </div>
                        </td>
                        <td>{c.citizen?.name || "Citizen"}</td>
                        <td>
                          <div>{c.assignedDepartment}</div>
                          <small style={{ color: "#6f6785" }}>
                            {c.assignedOfficer?.name || "Unassigned"}
                          </small>
                        </td>
                        <td>{c.priority || "Medium"}</td>
                        <td>
                          <span className={`admin-badge ${STATUS_BADGE[c.status] || "ab-submitted"}`}>
                            {c.status}
                          </span>
                          {isComplaintOverdue(c) && (
                            <div style={{ color: "#b93333", fontSize: 11.5, fontWeight: 700, marginTop: 3 }}>
                              {sla.label}
                            </div>
                          )}
                        </td>
                        <td>{formatDate(c.dueDate)}</td>
                        <td>
                          <button
                            className="admin-primary-btn admin-btn-sm"
                            onClick={() => openComplaintDetail(c._id, rec.panel)}
                          >
                            {rec.label}
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="admin-pagination">
                <span>
                  Page {complaintPagination.page} of {complaintPagination.totalPages} (
                  {complaintPagination.total} total)
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="admin-secondary-btn admin-btn-sm"
                    disabled={complaintPagination.page <= 1}
                    onClick={() => {
                      const next = { ...complaintFilters, page: complaintPagination.page - 1 };
                      setComplaintFilters(next);
                      loadComplaints(next);
                    }}
                  >
                    Previous
                  </button>
                  <button
                    className="admin-secondary-btn admin-btn-sm"
                    disabled={complaintPagination.page >= complaintPagination.totalPages}
                    onClick={() => {
                      const next = { ...complaintFilters, page: complaintPagination.page + 1 };
                      setComplaintFilters(next);
                      loadComplaints(next);
                    }}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      );
    }

    if (activePage === "Authorities") {
      return (
        <>
          <section className="admin-kpi-grid" style={{ marginBottom: 18 }}>
            <div className="admin-kpi-card">
              <span>Registered Authorities</span>
              <strong>{stats.totalAuthorities ?? authoritiesList.length}</strong>
              <small>{stats.activeAuthorities ?? 0} active officer accounts</small>
            </div>
            <div className="admin-kpi-card">
              <span>Pending Invitations</span>
              <strong>{stats.pendingInvitesCount ?? 0}</strong>
              <small>Unaccepted onboarding links awaiting signup</small>
            </div>
            <div className="admin-kpi-card">
              <span>Active Departments</span>
              <strong>{stats.totalDepartments ?? departments.filter((d) => d.isActive).length}</strong>
              <small>Civic departments configured for routing</small>
            </div>
            <div className="admin-kpi-card">
              <span>Departments Handling Cases</span>
              <strong>{stats.departmentsWithComplaintsCount ?? 0}</strong>
              <small>Departments with assigned citizen grievances</small>
            </div>
          </section>

          <div className="nx-subtabs" role="tablist" aria-label="Authority management sections">
            <button
              type="button"
              role="tab"
              aria-selected={authorityTab === "directory"}
              className={`nx-subtab ${authorityTab === "directory" ? "active" : ""}`}
              onClick={() => setAuthorityTab("directory")}
            >
              <Users size={15} /> Authority Directory ({authoritiesList.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authorityTab === "invite"}
              className={`nx-subtab ${authorityTab === "invite" ? "active" : ""}`}
              onClick={() => setAuthorityTab("invite")}
            >
              <UserPlus size={15} /> Invite Authority
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authorityTab === "invites"}
              className={`nx-subtab ${authorityTab === "invites" ? "active" : ""}`}
              onClick={() => {
                setAuthorityTab("invites");
                loadInvites();
              }}
            >
              <Mail size={15} /> Invitation History
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authorityTab === "contacts"}
              className={`nx-subtab ${authorityTab === "contacts" ? "active" : ""}`}
              onClick={() => setAuthorityTab("contacts")}
            >
              <Phone size={15} /> Official Contacts
            </button>
          </div>

          {authorityTab === "contacts" && (
            <AdminContactsSection
              departments={departments}
              onDataChanged={loadOverview}
            />
          )}

          {authorityTab === "directory" && (
            <AdminAuthoritySection
              departments={departments}
              supervisors={supervisors}
              onInviteClick={() => setAuthorityTab("invite")}
              onDataChanged={async () => {
                await Promise.all([loadLookups(), loadOverview()]);
              }}
            />
          )}

          {authorityTab === "invite" && (
          <section className="admin-page-card">
            <div className="admin-section-heading">
              <div>
                <h3>Invite an Authority</h3>
                <p>
                  Create a secure invitation for an authorized government representative.
                </p>
              </div>
            </div>

            <div className="admin-info-notice">
              <ShieldCheck size={20} />
              <div>
                <strong>Secure authority onboarding</strong>
                <p>
                  The invited person receives an email with a one-time registration
                  link valid for 24 hours.
                </p>
              </div>
            </div>

            <form className="admin-invite-form" onSubmit={handleInvite}>
              <div className="admin-form-field">
                <label htmlFor="authority-name">Full Name</label>
                <div className="admin-input-wrapper">
                  <Users size={17} />
                  <input
                    id="authority-name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Enter full name"
                    maxLength={100}
                    required
                  />
                </div>
              </div>

              <div className="admin-form-field">
                <label htmlFor="authority-email">Official Email</label>
                <div className="admin-input-wrapper">
                  <Mail size={17} />
                  <input
                    id="authority-email"
                    name="email"
                    type="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="officer@example.gov.in"
                    required
                  />
                </div>
              </div>

              <div className="admin-form-field">
                <label htmlFor="authority-phone">Phone Number</label>
                <div className="admin-input-wrapper">
                  <Phone size={17} />
                  <input
                    id="authority-phone"
                    name="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={handleChange}
                    placeholder="Enter phone number"
                    maxLength={20}
                    required
                  />
                </div>
              </div>

              <div className="admin-form-field">
                <label htmlFor="authority-role">Authority Level</label>
                <div className="admin-input-wrapper">
                  <ShieldCheck size={17} />
                  <select
                    id="authority-role"
                    name="role"
                    value={formData.role}
                    onChange={handleChange}
                    required
                  >
                    <option value="field_officer">Field Officer</option>
                    <option value="senior_officer">Senior Officer</option>
                    <option value="district_authority">District Authority</option>
                  </select>
                  <ChevronDown size={15} />
                </div>
              </div>

              <div className="admin-form-field">
                <label htmlFor="authority-department">Department</label>
                <div className="admin-input-wrapper">
                  <Building2 size={17} />
                  <input
                    id="authority-department"
                    name="department"
                    list="nagrikx-dept-list"
                    value={formData.department}
                    onChange={handleChange}
                    placeholder="e.g. Public Works Department"
                    maxLength={100}
                    required
                  />
                  <datalist id="nagrikx-dept-list">
                    {departments
                      .filter((d) => d.isActive)
                      .map((d) => (
                        <option key={d._id} value={d.name} />
                      ))}
                  </datalist>
                </div>
              </div>

              <div className="admin-form-field">
                <label htmlFor="authority-area">Administrative Area</label>
                <div className="admin-input-wrapper">
                  <MapPin size={17} />
                  <input
                    id="authority-area"
                    name="administrativeArea"
                    value={formData.administrativeArea}
                    onChange={handleChange}
                    placeholder="e.g. Mangalore"
                    maxLength={150}
                    required
                  />
                </div>
              </div>

              <div className="admin-form-field admin-full-width">
                <label htmlFor="authority-supervisor">
                  Reporting Supervisor (Optional)
                </label>
                <div className="admin-input-wrapper">
                  <Users size={17} />
                  <select
                    id="authority-supervisor"
                    name="reportsTo"
                    value={formData.reportsTo}
                    onChange={handleChange}
                  >
                    <option value="">No supervisor assigned</option>
                    {filteredSupervisors.map((sup) => (
                      <option key={sup._id} value={sup._id}>
                        {sup.name} ({sup.role?.replace(/_/g, " ")} · {sup.department || "Admin"} · {sup.administrativeArea || "All"})
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </div>
                <small>
                  Filtered to eligible active supervisors in the authority hierarchy.
                </small>
              </div>

              {error && (
                <div className="admin-message admin-error">
                  <AlertCircle size={17} />
                  {error}
                </div>
              )}

              {success && (
                <div className="admin-message admin-success">
                  <CheckCircle2 size={17} />
                  {success}
                </div>
              )}

              <div className="admin-form-actions admin-full-width">
                <button
                  type="button"
                  className="admin-secondary-btn"
                  onClick={clearForm}
                >
                  Clear Form
                </button>

                <button
                  type="submit"
                  className="admin-primary-btn"
                  disabled={loading}
                >
                  <Send size={16} />
                  {loading ? "Sending Invitation..." : "Send Invitation"}
                </button>
              </div>
            </form>
          </section>
          )}

          {authorityTab === "invites" && (
          <section className="admin-page-card">
            <div className="admin-section-heading">
              <div>
                <h3>Authority Invitations Tracker</h3>
                <p>Monitor pending, expired, or accepted invitations and revoke unused links.</p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <select
                  className="admin-select"
                  value={inviteStatusFilter}
                  onChange={(e) => {
                    setInviteStatusFilter(e.target.value);
                    loadInvites(e.target.value);
                  }}
                >
                  <option value="pending">Pending Invitations</option>
                  <option value="expired">Expired Invitations</option>
                  <option value="accepted">Accepted Invitations</option>
                  <option value="all">All Invitations</option>
                </select>
                <button
                  className="admin-secondary-btn admin-btn-sm"
                  onClick={() => loadInvites()}
                >
                  <RefreshCw size={14} /> Refresh
                </button>
              </div>
            </div>

            {inviteActionMsg.text && (
              <div
                className={`admin-message ${
                  inviteActionMsg.type === "success" ? "admin-success" : "admin-error"
                }`}
                style={{ marginBottom: 14 }}
              >
                {inviteActionMsg.text}
              </div>
            )}

            {invites.length === 0 ? (
              <div className="admin-empty-state" style={{ minHeight: 160 }}>
                <Mail size={30} />
                <h3>No {inviteStatusFilter} invitations</h3>
                <p>Invitations sent from the form above will appear here.</p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Invitee</th>
                      <th>Role</th>
                      <th>Department & Area</th>
                      <th>Expires / Accepted</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invites.map((inv) => {
                      const isAccepted = Boolean(inv.acceptedAt);
                      const isExpired = !isAccepted && new Date(inv.expiresAt) <= new Date();
                      return (
                        <tr key={inv._id}>
                          <td>
                            <strong>{inv.name}</strong>
                            <div style={{ fontSize: 11, color: "#89839b" }}>{inv.email}</div>
                          </td>
                          <td style={{ textTransform: "capitalize" }}>
                            {inv.role?.replace(/_/g, " ")}
                          </td>
                          <td>
                            <div>{inv.department}</div>
                            <small style={{ color: "#89839b" }}>{inv.administrativeArea}</small>
                          </td>
                          <td>
                            {isAccepted ? (
                              <span className="admin-badge ab-resolved">
                                Accepted {formatDate(inv.acceptedAt)}
                              </span>
                            ) : isExpired ? (
                              <span className="admin-badge ab-rejected">
                                Expired {formatDateTime(inv.expiresAt)}
                              </span>
                            ) : (
                              <span>Expires {formatDateTime(inv.expiresAt)}</span>
                            )}
                          </td>
                          <td>
                            {!isAccepted ? (
                              <div style={{ display: "flex", gap: 6 }}>
                                <button
                                  className="admin-secondary-btn admin-btn-sm"
                                  disabled={inviteBusyId === inv._id}
                                  onClick={() => handleResendInvite(inv)}
                                >
                                  <Send size={12} /> Resend
                                </button>
                                <button
                                  className="admin-danger-btn"
                                  disabled={inviteBusyId === inv._id}
                                  onClick={() => handleRevokeInvite(inv)}
                                >
                                  <Trash2 size={12} /> Revoke
                                </button>
                              </div>
                            ) : (
                              <span style={{ fontSize: 11, color: "#89839b" }}>Completed</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          )}
        </>
      );
    }

    if (activePage === "Departments") {
      return (
        <AdminDepartmentSection
          authorities={authoritiesList}
          onDataChanged={async () => {
            await Promise.all([loadLookups(), loadOverview()]);
          }}
        />
      );
    }

    if (activePage === "Reports & Analytics") {
      return (
        <ReportsAnalyticsPanel
          role="admin"
          departments={departments}
          title="Platform-Wide Reports & Analytics"
          subtitle="Live MongoDB metrics, trends, authority performance, SLA compliance, complaint map, and CSV exports."
        />
      );
    }

    if (activePage === "Reward Vouchers") {
      return <AdminVouchersSection />;
    }

    if (activePage === "Notifications") {
      return (
        <NotificationCenterPanel
          onCountChange={setUnreadCount}
          onNavigateRoute={(route, notif) => {
            if (notif?.complaint) {
              selectPage("Complaints");
              openComplaintDetail(notif.complaint);
            } else {
              selectPage(route || "Complaints");
            }
          }}
        />
      );
    }

    if (activePage === "Settings") {
      return (
        <div className="admin-grid-2" style={{ marginTop: 0 }}>
          <section className="admin-page-card">
            <div className="admin-section-heading">
              <div>
                <h3>Administrator Profile</h3>
                <p>Your platform administrator account information.</p>
              </div>
            </div>

            <div className="admin-profile">
              <div className="admin-profile-avatar">
                {user?.name?.charAt(0)?.toUpperCase() || "A"}
              </div>

              <h3>{user?.name || "Administrator"}</h3>
              <p>{user?.email || "Email unavailable"}</p>

              <div className="admin-profile-details">
                <p><strong>Name:</strong> {user?.name || "Not available"}</p>
                <p><strong>Email:</strong> {user?.email || "Not available"}</p>
                <p><strong>Phone:</strong> {user?.phone || "Not available"}</p>
                <p><strong>Account Role:</strong> Administrator</p>
              </div>
            </div>

            <form
              onSubmit={handleAdminProfileSave}
              style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 18 }}
            >
              <div className="admin-form-field">
                <label htmlFor="adm-prof-name">Update Name</label>
                <input
                  id="adm-prof-name"
                  value={profileForm.name}
                  onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                  required
                />
              </div>
              <div className="admin-form-field">
                <label htmlFor="adm-prof-phone">Update Phone</label>
                <input
                  id="adm-prof-phone"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  required
                />
              </div>

              {profileMsg.text && (
                <div
                  className={`admin-message ${
                    profileMsg.type === "success" ? "admin-success" : "admin-error"
                  }`}
                >
                  {profileMsg.text}
                </div>
              )}

              <div className="admin-form-actions">
                <button type="submit" className="admin-primary-btn" disabled={savingProfile}>
                  {savingProfile ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>
          </section>

          <section className="admin-page-card">
            <div className="admin-section-heading">
              <div>
                <h3>Security & Password</h3>
                <p>Update your administrator password securely.</p>
              </div>
            </div>

            <form
              onSubmit={handleAdminPasswordChange}
              style={{ display: "flex", flexDirection: "column", gap: 14 }}
            >
              <div className="admin-form-field">
                <label htmlFor="adm-curr-pw">Current Password</label>
                <input
                  id="adm-curr-pw"
                  type="password"
                  autoComplete="current-password"
                  value={passwordForm.currentPassword}
                  onChange={(e) =>
                    setPasswordForm({ ...passwordForm, currentPassword: e.target.value })
                  }
                  required
                />
              </div>
              <div className="admin-form-field">
                <label htmlFor="adm-new-pw">New Password</label>
                <input
                  id="adm-new-pw"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={passwordForm.newPassword}
                  onChange={(e) =>
                    setPasswordForm({ ...passwordForm, newPassword: e.target.value })
                  }
                  required
                />
              </div>
              <div className="admin-form-field">
                <label htmlFor="adm-conf-pw">Confirm New Password</label>
                <input
                  id="adm-conf-pw"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={passwordForm.confirmPassword}
                  onChange={(e) =>
                    setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })
                  }
                  required
                />
              </div>

              {passwordMsg.text && (
                <div
                  className={`admin-message ${
                    passwordMsg.type === "success" ? "admin-success" : "admin-error"
                  }`}
                >
                  {passwordMsg.text}
                </div>
              )}

              <div className="admin-form-actions" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                {onLogout && (
                  <button
                    type="button"
                    className="admin-secondary-btn"
                    onClick={onLogout}
                  >
                    <LogOut size={15} />
                    Sign Out
                  </button>
                )}
                <button type="submit" className="admin-primary-btn" disabled={savingPassword}>
                  <KeyRound size={15} />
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

    return null;
  };

  return (
    <div className="admin-dashboard">
      {sidebarOpen && (
        <button
          className="admin-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
        />
      )}

      <aside
        className={`admin-sidebar ${sidebarOpen ? "admin-sidebar-open" : ""}`}
      >
        <div className="admin-brand-row">
          <div className="admin-brand">
            <span><MapPin size={21} /></span>
            <strong>Nagrik<span>X</span></strong>
          </div>

          <button
            className="admin-sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="admin-sidebar-caption">ADMINISTRATION</div>

        <nav className="admin-sidebar-nav">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                className={`admin-nav-link ${
                  activePage === item.label ? "active" : ""
                }`}
                aria-current={activePage === item.label ? "page" : undefined}
                onClick={() => selectPage(item.label)}
              >
                <Icon size={19} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="admin-sidebar-bottom">
          <div className="admin-sidebar-user">
            <div className="admin-user-avatar">
              {user?.name?.charAt(0)?.toUpperCase() || "A"}
            </div>

            <div>
              <strong>{user?.name || "Administrator"}</strong>
              <small>Platform Admin</small>
            </div>
          </div>

          {onLogout && (
            <button className="admin-nav-link" onClick={onLogout}>
              <LogOut size={18} />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              className="admin-mobile-toggle"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </button>

            <div>
              <div className="admin-breadcrumb">
                NagrikX / Administration
              </div>
              <h1>{activePage}</h1>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <NotificationBellButton
              unreadCount={unreadCount}
              onClick={() => selectPage("Notifications")}
            />
            <div className="admin-topbar-user">
              <ShieldCheck size={18} />
              <span>{user?.name || "Administrator"}</span>
            </div>
          </div>
        </header>

        <main className="admin-content">
          {renderContent()}

          <footer className="admin-footer">
            <span>© 2026 NagrikX</span>
            <span>Your Voice. Our Action.</span>
          </footer>
        </main>
      </div>

      <AdminComplaintModal
        key={selectedComplaint?._id || "closed"}
        complaint={selectedComplaint}
        authorities={authoritiesList}
        departments={departments}
        initialPanel={modalInitialPanel}
        onClose={() => {
          setSelectedComplaint(null);
          setModalInitialPanel("");
        }}
        onUpdated={async (updated) => {
          setSelectedComplaint(updated);
          await Promise.all([loadOverview(), loadComplaints()]);
        }}
      />
    </div>
  );
}

export default AdminDashboard;
