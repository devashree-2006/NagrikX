import { useState, useEffect, useCallback } from "react";
import {
  LayoutDashboard,
  ClipboardList,
  Wrench,
  CheckCircle2,
  UserRound,
  LogOut,
  Menu,
  X,
  MapPin,
  Search,
  Clock,
  AlertTriangle,
  Send,
  HelpCircle,
  PlayCircle,
  Eye,
  ShieldCheck,
  RefreshCw,
  Bell,
} from "lucide-react";
import API from "./api/axios";
import "./AuthorityDashboards.css";
import {
  StatusBadge,
  PriorityBadge,
  ComplaintDetailModal,
  AccountProfilePanel,
} from "./components/AuthorityShared";
import {
  NotificationBellButton,
  NotificationCenterPanel,
} from "./components/NotificationWidgets";
import { useUnreadNotifications } from "./hooks/useUnreadNotifications";
import { formatDate, isComplaintOverdue } from "./utils/complaintFormat";

const NAV_ITEMS = [
  { id: "Overview", label: "Overview", icon: LayoutDashboard },
  { id: "My Assignments", label: "My Assignments", icon: ClipboardList },
  { id: "Field Workspace", label: "Inspection & Updates", icon: Wrench },
  { id: "Completed Work", label: "Completed Work", icon: CheckCircle2 },
  { id: "Notifications", label: "Notifications", icon: Bell },
  { id: "Profile & Security", label: "Profile & Security", icon: UserRound },
];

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

function FieldOfficerDashboard({ user, onBack, onLogout, onUserUpdate }) {
  const [activeTab, setActiveTab] = useState("Overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { unreadCount, setUnreadCount } = useUnreadNotifications();

  const [overview, setOverview] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [filters, setFilters] = useState({
    search: "",
    status: "All",
    priority: "All",
    category: "All",
    page: 1,
  });

  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [workspaceComplaintId, setWorkspaceComplaintId] = useState("");
  const [workspaceComplaint, setWorkspaceComplaint] = useState(null);
  const [workspaceAction, setWorkspaceAction] = useState("progress");
  const [actionText, setActionText] = useState("");

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const loadOverview = useCallback(async () => {
    try {
      const res = await API.get("/authority/field/overview");
      setOverview(res.data);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load field overview.",
      });
    }
  }, []);

  const loadComplaints = useCallback(async (overrideFilters) => {
    const active = overrideFilters || filters;
    const effectiveStatus =
      activeTab === "Completed Work" ? "Resolved" : active.status;
    try {
      setLoading(true);
      const params = {
        page: active.page,
        limit: 10,
      };
      if (active.search.trim()) params.search = active.search.trim();
      if (effectiveStatus !== "All") params.status = effectiveStatus;
      if (active.priority !== "All") params.priority = active.priority;
      if (active.category !== "All") params.category = active.category;

      const res = await API.get("/authority/field/complaints", { params });
      setComplaints(res.data.complaints || []);
      setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load assignments.",
      });
    } finally {
      setLoading(false);
    }
  }, [filters, activeTab]);

  const loadWorkspaceDetail = useCallback(async (id) => {
    if (!id) {
      setWorkspaceComplaint(null);
      return;
    }
    try {
      const res = await API.get(`/authority/field/complaints/${id}`);
      setWorkspaceComplaint(res.data.complaint);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load assignment details.",
      });
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadOverview();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadOverview]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (activeTab === "My Assignments") {
        loadComplaints();
      } else if (activeTab === "Completed Work") {
        loadComplaints({ ...filters, status: "Resolved", page: 1 });
      } else if (activeTab === "Field Workspace") {
        loadComplaints({ ...filters, status: "All", page: 1 });
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshAll = async (updatedComplaint) => {
    await Promise.all([loadOverview(), loadComplaints()]);
    if (updatedComplaint) {
      if (selectedComplaint?._id === updatedComplaint._id) {
        setSelectedComplaint(updatedComplaint);
      }
      if (workspaceComplaint?._id === updatedComplaint._id) {
        setWorkspaceComplaint(updatedComplaint);
      }
    }
  };

  const handleAccept = async (complaintId) => {
    setFeedback({ type: "", text: "" });
    try {
      setSubmitting(true);
      const res = await API.patch(`/authority/field/complaints/${complaintId}/accept`);
      setFeedback({ type: "success", text: res.data.message });
      await refreshAll(res.data.complaint);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to accept assignment.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleWorkspaceSubmit = async (e) => {
    e.preventDefault();
    if (!workspaceComplaint?._id) return;
    setFeedback({ type: "", text: "" });

    try {
      setSubmitting(true);
      let res;
      if (workspaceAction === "progress") {
        res = await API.patch(
          `/authority/field/complaints/${workspaceComplaint._id}/progress`,
          { note: actionText }
        );
      } else if (workspaceAction === "info") {
        res = await API.post(
          `/authority/field/complaints/${workspaceComplaint._id}/request-info`,
          { message: actionText }
        );
      } else if (workspaceAction === "resolution") {
        res = await API.post(
          `/authority/field/complaints/${workspaceComplaint._id}/submit-resolution`,
          { message: actionText }
        );
      } else if (workspaceAction === "escalate") {
        res = await API.post(
          `/authority/field/complaints/${workspaceComplaint._id}/escalate`,
          { reason: actionText }
        );
      }

      setActionText("");
      setFeedback({ type: "success", text: res.data.message });
      await refreshAll(res.data.complaint);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to complete action.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openInWorkspace = async (complaint) => {
    setWorkspaceComplaintId(complaint._id);
    setActiveTab("Field Workspace");
    setSidebarOpen(false);
    setFeedback({ type: "", text: "" });
    await loadWorkspaceDetail(complaint._id);
  };

  const stats = overview?.stats || {};
  const activeFieldQueue = complaints.filter(
    (c) => !["Verified Resolved", "Resolved", "Rejected"].includes(c.status)
  );

  return (
    <div className="auth-dash theme-field">
      {sidebarOpen && (
        <button
          className="ad-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
        />
      )}

      <aside className={`ad-sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="ad-brand-row">
          <button className="ad-brand" onClick={onBack}>
            <span className="ad-brand-mark"><MapPin size={20} /></span>
            <strong>Nagrik<span>X</span></strong>
          </button>
          <button
            className="ad-close-btn"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ad-role-pill">
          <span>Field Operations</span>
          <small>{user?.department || "Field Unit"} · {user?.administrativeArea || "Assigned Zone"}</small>
        </div>

        <nav className="ad-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badgeCount =
              item.id === "My Assignments" && stats.pendingAcceptance > 0
                ? stats.pendingAcceptance
                : null;
            return (
              <button
                key={item.id}
                className={`ad-nav-btn ${activeTab === item.id ? "active" : ""}`}
                aria-current={activeTab === item.id ? "page" : undefined}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                  setFeedback({ type: "", text: "" });
                }}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {badgeCount !== null && <span className="ad-nav-badge">{badgeCount}</span>}
              </button>
            );
          })}
        </nav>

        <div className="ad-sidebar-bottom">
          <div className="ad-user-card">
            <div className="ad-avatar">{user?.name?.charAt(0)?.toUpperCase() || "F"}</div>
            <div>
              <strong>{user?.name || "Field Officer"}</strong>
              <small>Field Officer</small>
            </div>
          </div>

          <button className="ad-nav-btn" onClick={onBack}>
            <LogOut size={17} />
            <span>Back to Home</span>
          </button>
          {onLogout && (
            <button className="ad-nav-btn" onClick={onLogout}>
              <LogOut size={17} />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

      <div className="ad-main">
        <header className="ad-topbar">
          <div className="ad-topbar-left">
            <button
              className="ad-mobile-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div>
              <div className="ad-breadcrumb">NagrikX / Field Officer Portal</div>
              <h1>{activeTab}</h1>
            </div>
          </div>

          <div className="ad-topbar-meta">
            <NotificationBellButton
              unreadCount={unreadCount}
              onClick={() => setActiveTab("Notifications")}
            />
            <span className="ad-scope-chip">
              <ShieldCheck size={15} />
              {user?.department || "Field Operations"} ({user?.administrativeArea || "Zone"})
            </span>
          </div>
        </header>

        <main className="ad-content">
          {feedback.text && (
            <div className={`ad-alert ${feedback.type}`} role="alert">
              {feedback.type === "success" ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
              {feedback.text}
            </div>
          )}

          {activeTab === "Overview" && (
            <>
              <section className="ad-banner">
                <div>
                  <span className="ad-eyebrow">
                    <Wrench size={14} /> FIELD OFFICER CONSOLE
                  </span>
                  <h2>Ready for action, {user?.name || "Officer"}</h2>
                  <p>
                    Inspect assigned grievances in {user?.administrativeArea || "your zone"}, record on-site
                    inspection notes, request citizen clarifications, and submit resolution reports.
                  </p>
                  <div className="ad-banner-actions">
                    <button className="ad-btn-primary" onClick={() => setActiveTab("My Assignments")}>
                      <ClipboardList size={15} /> View Assignments
                    </button>
                    <button className="ad-btn-secondary" onClick={() => setActiveTab("Field Workspace")}>
                      <Wrench size={15} /> Open Field Workspace
                    </button>
                  </div>
                </div>
                <div className="ad-banner-icon">
                  <Wrench size={44} />
                </div>
              </section>

              <section className="ad-kpi-grid">
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top">
                    <span className="ad-kpi-icon purple"><ClipboardList size={19} /></span>
                  </div>
                  <span>Total Assigned</span>
                  <strong>{stats.totalAssigned ?? 0}</strong>
                  <small>All assigned tasks</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top">
                    <span className="ad-kpi-icon amber"><PlayCircle size={19} /></span>
                  </div>
                  <span>Pending Acceptance</span>
                  <strong>{stats.pendingAcceptance ?? 0}</strong>
                  <small>Awaiting acknowledgement</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top">
                    <span className="ad-kpi-icon blue"><Wrench size={19} /></span>
                  </div>
                  <span>In Progress</span>
                  <strong>{stats.inProgress ?? 0}</strong>
                  <small>Active field work</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top">
                    <span className="ad-kpi-icon green"><CheckCircle2 size={19} /></span>
                  </div>
                  <span>Completed</span>
                  <strong>{stats.resolved ?? 0}</strong>
                  <small>{stats.resolutionSubmitted ?? 0} awaiting review</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top">
                    <span className="ad-kpi-icon red"><Clock size={19} /></span>
                  </div>
                  <span>Overdue / Escalated</span>
                  <strong>{(stats.overdue ?? 0) + (stats.escalated ?? 0)}</strong>
                  <small>{stats.overdue ?? 0} overdue · {stats.escalated ?? 0} escalated</small>
                </div>
              </section>

              {(stats.pendingAcceptance > 0 || stats.overdue > 0) && (
                <section className="ad-action-callout">
                  <div>
                    <strong>Action Needed Next</strong>
                    <p>
                      {stats.pendingAcceptance > 0
                        ? `${stats.pendingAcceptance} assigned complaint(s) are waiting for your acknowledgement. `
                        : ""}
                      {stats.overdue > 0
                        ? `${stats.overdue} task(s) are past their SLA due date and need urgent updates.`
                        : ""}
                    </p>
                  </div>
                  <button
                    className="ad-btn-primary"
                    onClick={() => setActiveTab("My Assignments")}
                  >
                    <PlayCircle size={15} /> Review My Queue
                  </button>
                </section>
              )}

              {overview?.supervisor && (
                <section className="ad-card" style={{ padding: "16px 22px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                    <div>
                      <small style={{ color: "#7b7492", fontWeight: 700 }}>REPORTING SUPERVISOR</small>
                      <div style={{ fontWeight: 700, marginTop: 2 }}>
                        {overview.supervisor.name} ({overview.supervisor.role?.replace(/_/g, " ")})
                      </div>
                    </div>
                    <div style={{ fontSize: 13, color: "#5c5574" }}>
                      {overview.supervisor.email} · {overview.supervisor.department}
                    </div>
                  </div>
                </section>
              )}

              <section className="ad-card">
                <div className="ad-card-header">
                  <div>
                    <h3>Priority Field Queue</h3>
                    <p>Active complaints currently assigned to you.</p>
                  </div>
                  <button className="ad-btn-secondary ad-btn-sm" onClick={loadOverview}>
                    <RefreshCw size={14} /> Refresh
                  </button>
                </div>

                {!overview?.recentAssignments?.length ? (
                  <div className="ad-empty">
                    <ClipboardList size={34} />
                    <h4>No active assignments</h4>
                    <p>When a Senior Officer or Admin assigns a grievance to you, it will appear here.</p>
                  </div>
                ) : (
                  <div className="ad-table-wrap">
                    <table className="ad-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Grievance</th>
                          <th>Location</th>
                          <th>Priority</th>
                          <th>Status</th>
                          <th>Due Date</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.recentAssignments.map((c) => (
                          <tr key={c._id}>
                            <td><strong>{c.complaintId}</strong></td>
                            <td>
                              <div style={{ fontWeight: 700 }}>{c.title}</div>
                              <small style={{ color: "#7b7492" }}>{c.category}</small>
                            </td>
                            <td>{c.location?.address}</td>
                            <td><PriorityBadge priority={c.priority} /></td>
                            <td><StatusBadge status={c.status} /></td>
                            <td>
                              {formatDate(c.dueDate)}
                              {isComplaintOverdue(c) && (
                                <div style={{ color: "#c43b3b", fontSize: 11, fontWeight: 700 }}>Overdue</div>
                              )}
                            </td>
                            <td>
                              <div className="ad-actions-row">
                                {["Assigned", "Reopened"].includes(c.status) && (
                                  <button
                                    className="ad-btn-success ad-btn-sm"
                                    disabled={submitting}
                                    onClick={() => handleAccept(c._id)}
                                  >
                                    Accept
                                  </button>
                                )}
                                <button
                                  className="ad-btn-primary ad-btn-sm"
                                  onClick={() => openInWorkspace(c)}
                                >
                                  Update
                                </button>
                                <button
                                  className="ad-btn-secondary ad-btn-sm"
                                  onClick={() => setSelectedComplaint(c)}
                                >
                                  <Eye size={14} />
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
            </>
          )}

          {(activeTab === "My Assignments" || activeTab === "Completed Work") && (
            <section className="ad-card">
              <div className="ad-card-header">
                <div>
                  <h3>{activeTab === "Completed Work" ? "Completed & Submitted Resolutions" : "Assigned Complaints"}</h3>
                  <p>
                    {activeTab === "Completed Work"
                      ? "Resolutions submitted by you and verified closures."
                      : "Search and manage all complaints assigned specifically to your account."}
                  </p>
                </div>
              </div>

              <div className="ad-filters">
                <div className="ad-search-box">
                  <Search size={16} />
                  <input
                    placeholder="Search ID, title, or location..."
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
                  />
                </div>

                {activeTab === "My Assignments" && (
                  <select
                    className="ad-select"
                    value={filters.status}
                    onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
                  >
                    <option value="All">All Statuses</option>
                    <option value="Assigned">Assigned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Resolution Submitted">Resolution Submitted</option>
                    <option value="Reopened">Reopened</option>
                    <option value="Escalated">Escalated</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                )}

                <select
                  className="ad-select"
                  value={filters.priority}
                  onChange={(e) => setFilters({ ...filters, priority: e.target.value, page: 1 })}
                >
                  <option value="All">All Priorities</option>
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>

                <select
                  className="ad-select"
                  value={filters.category}
                  onChange={(e) => setFilters({ ...filters, category: e.target.value, page: 1 })}
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat === "All" ? "All Categories" : cat}</option>
                  ))}
                </select>

                <button
                  className="ad-btn-primary"
                  onClick={() =>
                    loadComplaints(
                      activeTab === "Completed Work"
                        ? { ...filters, status: "Resolved", page: 1 }
                        : { ...filters, page: 1 }
                    )
                  }
                >
                  Apply Filters
                </button>
              </div>

              {loading ? (
                <div className="ad-empty"><p>Loading assignments...</p></div>
              ) : complaints.length === 0 ? (
                <div className="ad-empty">
                  <ClipboardList size={34} />
                  <h4>No matching complaints</h4>
                  <p>Try adjusting your search or filter criteria.</p>
                </div>
              ) : (
                <>
                  <div className="ad-table-wrap">
                    <table className="ad-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Title & Category</th>
                          <th>Location</th>
                          <th>Priority</th>
                          <th>Status</th>
                          <th>Updated</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {complaints.map((c) => (
                          <tr key={c._id}>
                            <td><strong>{c.complaintId}</strong></td>
                            <td>
                              <div style={{ fontWeight: 700 }}>{c.title}</div>
                              <small style={{ color: "#7b7492" }}>{c.category}</small>
                            </td>
                            <td>{c.location?.address}</td>
                            <td><PriorityBadge priority={c.priority} /></td>
                            <td><StatusBadge status={c.status} /></td>
                            <td>{formatDate(c.updatedAt)}</td>
                            <td>
                              <div className="ad-actions-row">
                                <button
                                  className="ad-btn-secondary ad-btn-sm"
                                  onClick={() => setSelectedComplaint(c)}
                                >
                                  Details
                                </button>
                                {!["Verified Resolved", "Resolved", "Rejected"].includes(c.status) && (
                                  <button
                                    className="ad-btn-primary ad-btn-sm"
                                    onClick={() => openInWorkspace(c)}
                                  >
                                    Work on Task
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="ad-pagination">
                    <span>
                      Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                    </span>
                    <div className="ad-actions-row">
                      <button
                        className="ad-btn-secondary ad-btn-sm"
                        disabled={pagination.page <= 1}
                        onClick={() => {
                          const next = { ...filters, page: pagination.page - 1 };
                          setFilters(next);
                          loadComplaints(next);
                        }}
                      >
                        Previous
                      </button>
                      <button
                        className="ad-btn-secondary ad-btn-sm"
                        disabled={pagination.page >= pagination.totalPages}
                        onClick={() => {
                          const next = { ...filters, page: pagination.page + 1 };
                          setFilters(next);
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
          )}

          {activeTab === "Field Workspace" && (
            <div className="ad-grid-2">
              <section className="ad-card">
                <div className="ad-card-header">
                  <div>
                    <h3>Select Active Assignment</h3>
                    <p>Choose an assigned complaint to log inspection progress or submit resolution.</p>
                  </div>
                </div>

                <div className="ad-field" style={{ marginBottom: 16 }}>
                  <label htmlFor="ws-select">Assigned Grievance</label>
                  <select
                    id="ws-select"
                    className="ad-select"
                    value={workspaceComplaintId}
                    onChange={(e) => {
                      setWorkspaceComplaintId(e.target.value);
                      loadWorkspaceDetail(e.target.value);
                    }}
                  >
                    <option value="">-- Select a complaint --</option>
                    {activeFieldQueue.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.complaintId} · {c.title} ({c.status})
                      </option>
                    ))}
                  </select>
                </div>

                {workspaceComplaint ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div className="ad-detail-grid">
                      <div className="ad-detail-item">
                        <small>Complaint ID</small>
                        <strong>{workspaceComplaint.complaintId}</strong>
                      </div>
                      <div className="ad-detail-item">
                        <small>Status</small>
                        <StatusBadge status={workspaceComplaint.status} />
                      </div>
                      <div className="ad-detail-item">
                        <small>Location</small>
                        <strong>{workspaceComplaint.location?.address}</strong>
                      </div>
                      <div className="ad-detail-item">
                        <small>Citizen Contact</small>
                        <strong>
                          {workspaceComplaint.complainantContact?.name ||
                            workspaceComplaint.citizen?.name ||
                            "Citizen"}{" "}
                          ·{" "}
                          {workspaceComplaint.complainantContact?.phone ||
                            workspaceComplaint.citizen?.phone ||
                            "Not available"}
                        </strong>
                        {(workspaceComplaint.complainantContact?.email ||
                          workspaceComplaint.citizen?.email) && (
                          <div style={{ fontSize: 12, color: "#5b5374", marginTop: 2 }}>
                            {workspaceComplaint.complainantContact?.email ||
                              workspaceComplaint.citizen?.email}
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <small style={{ color: "#7b7492", fontWeight: 700 }}>CITIZEN DESCRIPTION</small>
                      <p style={{ margin: "6px 0 0", fontSize: 13, lineHeight: 1.6 }}>
                        {workspaceComplaint.description}
                      </p>
                    </div>

                    {["Assigned", "Reopened"].includes(workspaceComplaint.status) && (
                      <div>
                        <button
                          className="ad-btn-success"
                          disabled={submitting}
                          onClick={() => handleAccept(workspaceComplaint._id)}
                        >
                          <PlayCircle size={15} /> Accept Assignment & Start Work
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="ad-empty">
                    <Wrench size={32} />
                    <h4>No complaint selected</h4>
                    <p>Pick an active assignment from the dropdown above.</p>
                  </div>
                )}
              </section>

              <section className="ad-card">
                <div className="ad-card-header">
                  <div>
                    <h3>Record Field Action</h3>
                    <p>Every update is logged with your identity and timestamp in the activity timeline.</p>
                  </div>
                </div>

                {!workspaceComplaint ? (
                  <div className="ad-empty">
                    <p>Select a complaint on the left to unlock field actions.</p>
                  </div>
                ) : (
                  <form onSubmit={handleWorkspaceSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div className="ad-field">
                      <label htmlFor="ws-action">Action Type</label>
                      <select
                        id="ws-action"
                        className="ad-select"
                        value={workspaceAction}
                        onChange={(e) => setWorkspaceAction(e.target.value)}
                      >
                        <option value="progress">Add Inspection Note / Progress Update</option>
                        <option value="info">Request Additional Information from Citizen</option>
                        <option value="resolution">Submit Resolution Report for Review</option>
                        <option value="escalate">Report Issue Requiring Escalation</option>
                      </select>
                    </div>

                    <div className="ad-field">
                      <label htmlFor="ws-text">
                        {workspaceAction === "progress" && "Inspection Notes"}
                        {workspaceAction === "info" && "Information Needed from Citizen"}
                        {workspaceAction === "resolution" && "Resolution Summary & Work Completed"}
                        {workspaceAction === "escalate" && "Reason for Escalation"}
                      </label>
                      <textarea
                        id="ws-text"
                        className="ad-textarea"
                        value={actionText}
                        onChange={(e) => setActionText(e.target.value)}
                        placeholder="Enter clear, accurate field details..."
                        required
                      />
                    </div>

                    <div className="ad-actions-row">
                      <button
                        type="submit"
                        disabled={submitting}
                        className={
                          workspaceAction === "escalate"
                            ? "ad-btn-danger"
                            : workspaceAction === "resolution"
                              ? "ad-btn-success"
                              : "ad-btn-primary"
                        }
                      >
                        {workspaceAction === "info" ? <HelpCircle size={15} /> : <Send size={15} />}
                        {submitting ? "Submitting..." : "Submit Field Update"}
                      </button>
                      <button
                        type="button"
                        className="ad-btn-secondary"
                        onClick={() => setSelectedComplaint(workspaceComplaint)}
                      >
                        View Full Timeline
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </div>
          )}

          {activeTab === "Notifications" && (
            <NotificationCenterPanel
              onCountChange={setUnreadCount}
              onNavigateRoute={(route) => setActiveTab(route || "My Assignments")}
            />
          )}

          {activeTab === "Profile & Security" && (
            <AccountProfilePanel user={user} onUserUpdate={onUserUpdate} />
          )}
        </main>

        <footer className="ad-footer">
          <span>© 2026 NagrikX Field Operations</span>
          <span>Role-Secured Civic Grievance Platform</span>
        </footer>
      </div>

      <ComplaintDetailModal
        complaint={selectedComplaint}
        onClose={() => setSelectedComplaint(null)}
        renderActions={(c) =>
          !["Verified Resolved", "Resolved", "Rejected"].includes(c.status) ? (
            <div className="ad-actions-row">
              {["Assigned", "Reopened"].includes(c.status) && (
                <button
                  className="ad-btn-success ad-btn-sm"
                  disabled={submitting}
                  onClick={() => handleAccept(c._id)}
                >
                  <PlayCircle size={14} /> Accept Assignment
                </button>
              )}
              <button
                className="ad-btn-primary ad-btn-sm"
                onClick={() => {
                  setSelectedComplaint(null);
                  openInWorkspace(c);
                }}
              >
                <Wrench size={14} /> Open in Field Workspace
              </button>
            </div>
          ) : null
        }
      />
    </div>
  );
}

export default FieldOfficerDashboard;
