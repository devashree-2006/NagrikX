import { useState, useEffect, useCallback } from "react";
import {
  LayoutDashboard,
  FolderKanban,
  ClipboardCheck,
  Users,
  BarChart3,
  UserRound,
  LogOut,
  Menu,
  X,
  MapPin,
  Search,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  RotateCcw,
  ArrowUpRight,
  Clock,
  ShieldCheck,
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
import ReportsAnalyticsPanel from "./components/ReportsAnalyticsPanel";
import {
  NotificationBellButton,
  NotificationCenterPanel,
} from "./components/NotificationWidgets";
import { useUnreadNotifications } from "./hooks/useUnreadNotifications";
import { formatDate, isComplaintOverdue } from "./utils/complaintFormat";

const NAV_ITEMS = [
  { id: "Overview", label: "Overview", icon: LayoutDashboard },
  { id: "Jurisdiction Queue", label: "Jurisdiction Queue", icon: FolderKanban },
  { id: "Resolution Reviews", label: "Resolution Reviews", icon: ClipboardCheck },
  { id: "Field Officers", label: "Field Officers", icon: Users },
  { id: "Department Reports", label: "Department Reports", icon: BarChart3 },
  { id: "Notifications", label: "Notifications", icon: Bell },
  { id: "Profile & Security", label: "Profile & Security", icon: UserRound },
];

function SeniorOfficerDashboard({ user, onBack, onLogout, onUserUpdate }) {
  const [activeTab, setActiveTab] = useState("Overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { unreadCount, setUnreadCount } = useUnreadNotifications();

  const [overview, setOverview] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [reviewQueue, setReviewQueue] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [filters, setFilters] = useState({
    search: "",
    status: "All",
    priority: "All",
    assignedOfficer: "All",
    overdue: false,
    page: 1,
  });

  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignForm, setAssignForm] = useState({ officerId: "", priority: "Medium", dueDate: "" });
  const [reviewRemarksMap, setReviewRemarksMap] = useState({});
  const [escalateTarget, setEscalateTarget] = useState(null);
  const [escalateReason, setEscalateReason] = useState("");

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const loadOverview = useCallback(async () => {
    try {
      const res = await API.get("/authority/senior/overview");
      setOverview(res.data);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load supervisory overview.",
      });
    }
  }, []);

  const loadOfficers = useCallback(async () => {
    try {
      const res = await API.get("/authority/senior/officers");
      setOfficers(res.data.officers || []);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load Field Officers.",
      });
    }
  }, []);

  const loadComplaints = useCallback(async (custom) => {
    const active = custom || filters;
    try {
      setLoading(true);
      const params = { page: active.page, limit: 10 };
      if (active.search.trim()) params.search = active.search.trim();
      if (active.status !== "All") params.status = active.status;
      if (active.priority !== "All") params.priority = active.priority;
      if (active.assignedOfficer !== "All") params.assignedOfficer = active.assignedOfficer;
      if (active.overdue) params.overdue = "true";

      const res = await API.get("/authority/senior/complaints", { params });
      setComplaints(res.data.complaints || []);
      setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load jurisdiction complaints.",
      });
    } finally {
      setLoading(false);
    }
  }, [filters]);

  const loadReviewQueue = useCallback(async () => {
    try {
      setLoading(true);
      const res = await API.get("/authority/senior/complaints", {
        params: { status: "Resolution Submitted", limit: 50 },
      });
      setReviewQueue(res.data.complaints || []);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load resolution reviews.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadOverview();
      loadOfficers();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadOverview, loadOfficers]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (activeTab === "Jurisdiction Queue") loadComplaints();
      if (activeTab === "Resolution Reviews") loadReviewQueue();
      if (activeTab === "Field Officers") loadOfficers();
    }, 0);
    return () => clearTimeout(timer);
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshData = async () => {
    await Promise.all([loadOverview(), loadOfficers()]);
    if (activeTab === "Jurisdiction Queue") await loadComplaints();
    if (activeTab === "Resolution Reviews") await loadReviewQueue();
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignTarget) return;
    setFeedback({ type: "", text: "" });
    try {
      setSubmitting(true);
      const res = await API.patch(
        `/authority/senior/complaints/${assignTarget._id}/assign`,
        assignForm
      );
      setFeedback({ type: "success", text: res.data.message });
      setAssignTarget(null);
      setAssignForm({ officerId: "", priority: "Medium", dueDate: "" });
      await refreshData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to assign complaint.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewDecision = async (complaintId, decision) => {
    const remarks = reviewRemarksMap[complaintId] || "";
    if (decision === "return" && !remarks.trim()) {
      setFeedback({
        type: "error",
        text: "Please enter remarks explaining why the resolution is being returned.",
      });
      return;
    }

    setFeedback({ type: "", text: "" });
    try {
      setSubmitting(true);
      const res = await API.post(
        `/authority/senior/complaints/${complaintId}/review-resolution`,
        { decision, remarks }
      );
      setFeedback({ type: "success", text: res.data.message });
      await refreshData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to submit review decision.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEscalateSubmit = async (e) => {
    e.preventDefault();
    if (!escalateTarget) return;
    setFeedback({ type: "", text: "" });
    try {
      setSubmitting(true);
      const res = await API.post(
        `/authority/senior/complaints/${escalateTarget._id}/escalate`,
        { reason: escalateReason }
      );
      setFeedback({ type: "success", text: res.data.message });
      setEscalateTarget(null);
      setEscalateReason("");
      await refreshData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to escalate complaint.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const stats = overview?.stats || {};
  const activeOfficers = officers.filter((o) => o.accountStatus === "active");

  return (
    <div className="auth-dash theme-senior">
      {sidebarOpen && (
        <button className="ad-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar" />
      )}

      <aside className={`ad-sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="ad-brand-row">
          <button className="ad-brand" onClick={onBack}>
            <span className="ad-brand-mark"><MapPin size={20} /></span>
            <strong>Nagrik<span>X</span></strong>
          </button>
          <button className="ad-close-btn" onClick={() => setSidebarOpen(false)} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>

        <div className="ad-role-pill">
          <span>Department Supervision</span>
          <small>{user?.department || "Department"} · {user?.administrativeArea || "Area"}</small>
        </div>

        <nav className="ad-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badge =
              item.id === "Resolution Reviews" && stats.awaitingReviewCount > 0
                ? stats.awaitingReviewCount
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
                {badge !== null && <span className="ad-nav-badge">{badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="ad-sidebar-bottom">
          <div className="ad-user-card">
            <div className="ad-avatar">{user?.name?.charAt(0)?.toUpperCase() || "S"}</div>
            <div>
              <strong>{user?.name || "Senior Officer"}</strong>
              <small>Senior Officer</small>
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
            <button className="ad-mobile-btn" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">
              <Menu size={20} />
            </button>
            <div>
              <div className="ad-breadcrumb">NagrikX / Senior Officer Portal</div>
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
              {user?.department || "Department"} · {user?.administrativeArea || "Jurisdiction"}
            </span>
          </div>
        </header>

        <main className="ad-content">
          {feedback.text && (
            <div className={`ad-alert ${feedback.type}`}>
              {feedback.type === "success" ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
              {feedback.text}
            </div>
          )}

          {activeTab === "Overview" && (
            <>
              <section className="ad-banner">
                <div>
                  <span className="ad-eyebrow"><ClipboardCheck size={14} /> SUPERVISORY CONTROL</span>
                  <h2>Department Oversight, {user?.name || "Officer"}</h2>
                  <p>
                    Assign field officers within {user?.department || "your department"} ({user?.administrativeArea || "your area"}),
                    approve or return submitted resolutions, and monitor SLA deadlines.
                  </p>
                  <div className="ad-banner-actions">
                    <button className="ad-btn-primary" onClick={() => setActiveTab("Resolution Reviews")}>
                      <ClipboardCheck size={15} /> Review Submissions ({stats.awaitingReviewCount ?? 0})
                    </button>
                    <button className="ad-btn-secondary" onClick={() => setActiveTab("Jurisdiction Queue")}>
                      <FolderKanban size={15} /> Manage Queue
                    </button>
                  </div>
                </div>
                <div className="ad-banner-icon"><ClipboardCheck size={44} /></div>
              </section>

              <section className="ad-kpi-grid">
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon purple"><FolderKanban size={19} /></span></div>
                  <span>Jurisdiction Total</span>
                  <strong>{stats.totalComplaints ?? 0}</strong>
                  <small>{stats.unassignedCount ?? 0} unassigned</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon amber"><ClipboardCheck size={19} /></span></div>
                  <span>Awaiting Review</span>
                  <strong>{stats.awaitingReviewCount ?? 0}</strong>
                  <small>Requires approval</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon blue"><Users size={19} /></span></div>
                  <span>Active Field Officers</span>
                  <strong>{stats.fieldOfficerCount ?? 0}</strong>
                  <small>{stats.inProgressCount ?? 0} cases in progress</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon red"><Clock size={19} /></span></div>
                  <span>Overdue Cases</span>
                  <strong>{stats.overdueCount ?? 0}</strong>
                  <small>{stats.escalatedCount ?? 0} escalated</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon green"><CheckCircle2 size={19} /></span></div>
                  <span>Verified Resolved</span>
                  <strong>{stats.resolvedCount ?? 0}</strong>
                  <small>Approved closures</small>
                </div>
              </section>

              {(stats.awaitingReviewCount > 0 || stats.unassignedCount > 0 || stats.overdueCount > 0) && (
                <section className="ad-action-callout">
                  <div>
                    <strong>Supervisor Attention Required</strong>
                    <p>
                      {stats.awaitingReviewCount > 0
                        ? `${stats.awaitingReviewCount} field resolution(s) awaiting approval. `
                        : ""}
                      {stats.unassignedCount > 0
                        ? `${stats.unassignedCount} complaint(s) waiting for officer assignment. `
                        : ""}
                      {stats.overdueCount > 0
                        ? `${stats.overdueCount} complaint(s) past target SLA.`
                        : ""}
                    </p>
                  </div>
                  <div className="ad-actions-row">
                    {stats.awaitingReviewCount > 0 && (
                      <button
                        className="ad-btn-primary"
                        onClick={() => setActiveTab("Resolution Reviews")}
                      >
                        <ClipboardCheck size={15} /> Approve Resolutions
                      </button>
                    )}
                    {stats.unassignedCount > 0 && (
                      <button
                        className="ad-btn-secondary"
                        onClick={() => setActiveTab("Jurisdiction Queue")}
                      >
                        <FolderKanban size={15} /> Assign Officers
                      </button>
                    )}
                  </div>
                </section>
              )}

              <div className="ad-grid-2">
                <section className="ad-card">
                  <div className="ad-card-header">
                    <div>
                      <h3>Pending Resolution Approvals</h3>
                      <p>Field resolutions waiting for your verification.</p>
                    </div>
                    <button className="ad-btn-secondary ad-btn-sm" onClick={() => setActiveTab("Resolution Reviews")}>
                      Open Queue
                    </button>
                  </div>
                  {!overview?.reviewQueue?.length ? (
                    <div className="ad-empty"><p>No submitted resolutions awaiting approval.</p></div>
                  ) : (
                    <div className="ad-timeline">
                      {overview.reviewQueue.map((c) => (
                        <div className="ad-timeline-item" key={c._id}>
                          <div className="ad-timeline-top">
                            <strong>{c.complaintId} · {c.title}</strong>
                            <PriorityBadge priority={c.priority} />
                          </div>
                          <p>Submitted by {c.assignedOfficer?.name || "Field Officer"}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="ad-card">
                  <div className="ad-card-header">
                    <div>
                      <h3>Overdue SLA Watchlist</h3>
                      <p>Grievances past their target due date.</p>
                    </div>
                    <button
                      className="ad-btn-secondary ad-btn-sm"
                      onClick={() => {
                        setFilters({ ...filters, overdue: true, page: 1 });
                        setActiveTab("Jurisdiction Queue");
                      }}
                    >
                      View Overdue
                    </button>
                  </div>
                  {!overview?.overdueQueue?.length ? (
                    <div className="ad-empty"><p>No overdue complaints in your jurisdiction.</p></div>
                  ) : (
                    <div className="ad-timeline">
                      {overview.overdueQueue.map((c) => (
                        <div className="ad-timeline-item" key={c._id}>
                          <div className="ad-timeline-top">
                            <strong>{c.complaintId} · {c.title}</strong>
                            <span style={{ color: "#b93333", fontWeight: 700 }}>Due {formatDate(c.dueDate)}</span>
                          </div>
                          <p>Assigned: {c.assignedOfficer?.name || "Unassigned"} · {c.status}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}

          {activeTab === "Jurisdiction Queue" && (
            <section className="ad-card">
              <div className="ad-card-header">
                <div>
                  <h3>Jurisdiction Complaint Queue</h3>
                  <p>Assign field officers, track progress, and escalate stalled issues.</p>
                </div>
              </div>

              <div className="ad-filters">
                <div className="ad-search-box">
                  <Search size={16} />
                  <input
                    placeholder="Search ID, title, or area..."
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
                  />
                </div>
                <select
                  className="ad-select"
                  value={filters.status}
                  onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
                >
                  <option value="All">All Statuses</option>
                  <option value="Submitted">Submitted</option>
                  <option value="Assigned">Assigned</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Resolution Submitted">Resolution Submitted</option>
                  <option value="Reopened">Reopened</option>
                  <option value="Escalated">Escalated</option>
                  <option value="Resolved">Resolved</option>
                </select>
                <select
                  className="ad-select"
                  value={filters.assignedOfficer}
                  onChange={(e) => setFilters({ ...filters, assignedOfficer: e.target.value, page: 1 })}
                >
                  <option value="All">All Field Officers</option>
                  {officers.map((o) => (
                    <option key={o._id} value={o._id}>{o.name}</option>
                  ))}
                </select>
                <label className="ad-checkbox-chip">
                  <input
                    type="checkbox"
                    checked={filters.overdue}
                    onChange={(e) => setFilters({ ...filters, overdue: e.target.checked, page: 1 })}
                  />
                  Overdue only
                </label>
                <button className="ad-btn-primary" onClick={() => loadComplaints({ ...filters, page: 1 })}>
                  Apply
                </button>
              </div>

              {loading ? (
                <div className="ad-empty"><p>Loading complaints...</p></div>
              ) : complaints.length === 0 ? (
                <div className="ad-empty">
                  <FolderKanban size={34} />
                  <h4>No complaints match your filters</h4>
                  <p>Adjust search or filter selections to inspect other records.</p>
                </div>
              ) : (
                <>
                  <div className="ad-table-wrap">
                    <table className="ad-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Grievance</th>
                          <th>Location</th>
                          <th>Assigned Officer</th>
                          <th>Priority</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {complaints.map((c) => {
                          const closed = ["Verified Resolved", "Resolved", "Rejected"].includes(c.status);
                          return (
                            <tr key={c._id}>
                              <td><strong>{c.complaintId}</strong></td>
                              <td>
                                <div style={{ fontWeight: 700 }}>{c.title}</div>
                                <small style={{ color: "#7b7492" }}>{c.category}</small>
                              </td>
                              <td>{c.location?.address}</td>
                              <td>{c.assignedOfficer?.name || <span style={{ color: "#b56c0d" }}>Unassigned</span>}</td>
                              <td><PriorityBadge priority={c.priority} /></td>
                              <td>
                                <StatusBadge status={c.status} />
                                {isComplaintOverdue(c) && (
                                  <div style={{ color: "#c43b3b", fontSize: 11, fontWeight: 700 }}>Overdue</div>
                                )}
                              </td>
                              <td>
                                <div className="ad-actions-row">
                                  <button
                                    className="ad-btn-secondary ad-btn-sm"
                                    onClick={() => setSelectedComplaint(c)}
                                  >
                                    Details
                                  </button>
                                  {!closed && (
                                    <>
                                      <button
                                        className="ad-btn-primary ad-btn-sm"
                                        onClick={() => {
                                          setAssignTarget(c);
                                          setAssignForm({
                                            officerId: c.assignedOfficer?._id || "",
                                            priority: c.priority || "Medium",
                                            dueDate: c.dueDate ? new Date(c.dueDate).toISOString().slice(0, 10) : "",
                                          });
                                        }}
                                      >
                                        <UserCheck size={13} /> {c.assignedOfficer ? "Reassign" : "Assign"}
                                      </button>
                                      <button
                                        className="ad-btn-danger ad-btn-sm"
                                        onClick={() => {
                                          setEscalateTarget(c);
                                          setEscalateReason("");
                                        }}
                                      >
                                        <ArrowUpRight size={13} /> Escalate
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="ad-pagination">
                    <span>Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)</span>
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

          {activeTab === "Resolution Reviews" && (
            <section className="ad-card">
              <div className="ad-card-header">
                <div>
                  <h3>Resolution Approval Queue</h3>
                  <p>Verify field resolution details before closing a citizen grievance.</p>
                </div>
              </div>

              {loading ? (
                <div className="ad-empty"><p>Loading submissions...</p></div>
              ) : reviewQueue.length === 0 ? (
                <div className="ad-empty">
                  <ClipboardCheck size={34} />
                  <h4>No resolutions awaiting review</h4>
                  <p>Submitted field resolutions will appear here for your approval.</p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {reviewQueue.map((c) => (
                    <div className="ad-timeline-item" key={c._id} style={{ padding: 18 }}>
                      <div className="ad-card-header" style={{ marginBottom: 10 }}>
                        <div>
                          <small style={{ color: "#7b7492", fontWeight: 700 }}>
                            {c.complaintId} · {c.location?.address}
                          </small>
                          <h4 style={{ margin: "2px 0 0" }}>{c.title}</h4>
                        </div>
                        <div className="ad-actions-row">
                          <PriorityBadge priority={c.priority} />
                          <button className="ad-btn-secondary ad-btn-sm" onClick={() => setSelectedComplaint(c)}>
                            Inspect Full Record
                          </button>
                        </div>
                      </div>

                      <p style={{ marginBottom: 10 }}>
                        <strong>Field Officer:</strong> {c.assignedOfficer?.name || "Officer"} ·{" "}
                        <strong>Resolution Report:</strong> {c.authorityResolution?.message || "No summary"}
                      </p>

                      <div className="ad-field" style={{ marginBottom: 12 }}>
                        <label htmlFor={`rev-${c._id}`}>Review Remarks (required if returning for rework)</label>
                        <input
                          id={`rev-${c._id}`}
                          className="ad-input"
                          placeholder="Add verification notes or rework instructions..."
                          value={reviewRemarksMap[c._id] || ""}
                          onChange={(e) =>
                            setReviewRemarksMap({ ...reviewRemarksMap, [c._id]: e.target.value })
                          }
                        />
                      </div>

                      <div className="ad-actions-row">
                        <button
                          className="ad-btn-success"
                          disabled={submitting}
                          onClick={() => handleReviewDecision(c._id, "approve")}
                        >
                          <CheckCircle2 size={15} /> Approve & Mark Resolved
                        </button>
                        <button
                          className="ad-btn-danger"
                          disabled={submitting}
                          onClick={() => handleReviewDecision(c._id, "return")}
                        >
                          <RotateCcw size={15} /> Return Incomplete Work
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === "Field Officers" && (
            <section className="ad-card">
              <div className="ad-card-header">
                <div>
                  <h3>Field Officers in Jurisdiction</h3>
                  <p>Live caseload and completion metrics for officers under your supervision.</p>
                </div>
              </div>

              {officers.length === 0 ? (
                <div className="ad-empty">
                  <Users size={34} />
                  <h4>No Field Officers found</h4>
                  <p>Field Officers invited for your department and area will appear here.</p>
                </div>
              ) : (
                <div className="ad-table-wrap">
                  <table className="ad-table">
                    <thead>
                      <tr>
                        <th>Officer</th>
                        <th>Department & Area</th>
                        <th>Status</th>
                        <th>Total</th>
                        <th>In Progress</th>
                        <th>Awaiting Review</th>
                        <th>Resolved</th>
                        <th>Overdue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {officers.map((o) => (
                        <tr key={o._id}>
                          <td>
                            <strong>{o.name}</strong>
                            <div style={{ fontSize: 12, color: "#7b7492" }}>{o.email}</div>
                          </td>
                          <td>{o.department} · {o.administrativeArea}</td>
                          <td>
                            <span className={`ad-badge ${o.accountStatus === "active" ? "badge-resolved" : "badge-rejected"}`}>
                              {o.accountStatus}
                            </span>
                          </td>
                          <td><strong>{o.metrics?.totalAssigned ?? 0}</strong></td>
                          <td>{o.metrics?.inProgress ?? 0}</td>
                          <td>{o.metrics?.awaitingReview ?? 0}</td>
                          <td>{o.metrics?.resolved ?? 0}</td>
                          <td style={{ color: (o.metrics?.overdue ?? 0) > 0 ? "#c43b3b" : "inherit", fontWeight: 700 }}>
                            {o.metrics?.overdue ?? 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === "Department Reports" && (
            <ReportsAnalyticsPanel
              role="senior_officer"
              title="Department Reports & Analytics"
              subtitle={`Scoped strictly to ${user?.department || "your department"} (${user?.administrativeArea || "jurisdiction"}).`}
            />
          )}

          {activeTab === "Notifications" && (
            <NotificationCenterPanel
              onCountChange={setUnreadCount}
              onNavigateRoute={(route) => setActiveTab(route || "Jurisdiction Queue")}
            />
          )}

          {activeTab === "Profile & Security" && (
            <AccountProfilePanel user={user} onUserUpdate={onUserUpdate} />
          )}
        </main>

        <footer className="ad-footer">
          <span>© 2026 NagrikX Department Supervision</span>
          <span>Jurisdiction-Enforced Civic Portal</span>
        </footer>
      </div>

      <ComplaintDetailModal
        complaint={selectedComplaint}
        onClose={() => setSelectedComplaint(null)}
      />

      {assignTarget && (
        <div className="ad-modal-backdrop" role="dialog" aria-modal="true">
          <div className="ad-modal" style={{ maxWidth: 520 }}>
            <div className="ad-modal-header">
              <h3>Assign Field Officer · {assignTarget.complaintId}</h3>
              <button className="ad-btn-secondary ad-btn-sm" onClick={() => setAssignTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <form className="ad-modal-body" onSubmit={handleAssignSubmit}>
              <div className="ad-field">
                <label htmlFor="assign-officer">Field Officer (Jurisdiction Only)</label>
                <select
                  id="assign-officer"
                  className="ad-select"
                  value={assignForm.officerId}
                  onChange={(e) => setAssignForm({ ...assignForm, officerId: e.target.value })}
                  required
                >
                  <option value="">-- Select active Field Officer --</option>
                  {activeOfficers.map((o) => (
                    <option key={o._id} value={o._id}>
                      {o.name} ({o.metrics?.inProgress ?? 0} active)
                    </option>
                  ))}
                </select>
              </div>
              <div className="ad-form-grid">
                <div className="ad-field">
                  <label htmlFor="assign-prio">Priority</label>
                  <select
                    id="assign-prio"
                    className="ad-select"
                    value={assignForm.priority}
                    onChange={(e) => setAssignForm({ ...assignForm, priority: e.target.value })}
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>
                <div className="ad-field">
                  <label htmlFor="assign-due">Target Due Date</label>
                  <input
                    id="assign-due"
                    type="date"
                    className="ad-input"
                    value={assignForm.dueDate}
                    onChange={(e) => setAssignForm({ ...assignForm, dueDate: e.target.value })}
                  />
                </div>
              </div>
              <div className="ad-actions-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="ad-btn-secondary" onClick={() => setAssignTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="ad-btn-primary" disabled={submitting}>
                  {submitting ? "Assigning..." : "Confirm Assignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {escalateTarget && (
        <div className="ad-modal-backdrop" role="dialog" aria-modal="true">
          <div className="ad-modal" style={{ maxWidth: 500 }}>
            <div className="ad-modal-header">
              <h3>Escalate to District Authority · {escalateTarget.complaintId}</h3>
              <button className="ad-btn-secondary ad-btn-sm" onClick={() => setEscalateTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <form className="ad-modal-body" onSubmit={handleEscalateSubmit}>
              <div className="ad-field">
                <label htmlFor="esc-reason">Escalation Reason</label>
                <textarea
                  id="esc-reason"
                  className="ad-textarea"
                  value={escalateReason}
                  onChange={(e) => setEscalateReason(e.target.value)}
                  placeholder="Describe why district-level intervention is required..."
                  required
                />
              </div>
              <div className="ad-actions-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="ad-btn-secondary" onClick={() => setEscalateTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="ad-btn-danger" disabled={submitting}>
                  {submitting ? "Escalating..." : "Escalate Complaint"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default SeniorOfficerDashboard;
