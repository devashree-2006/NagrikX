import { useState, useEffect, useCallback } from "react";
import {
  LayoutDashboard,
  Building2,
  AlertOctagon,
  Layers,
  Users,
  PieChart,
  UserRound,
  LogOut,
  Menu,
  X,
  MapPin,
  Search,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  UserCheck,
  ArrowUpRight,
  Clock,
  ShieldCheck,
  Flame,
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
import { isComplaintOverdue } from "./utils/complaintFormat";

const NAV_ITEMS = [
  { id: "Overview", label: "Overview", icon: LayoutDashboard },
  { id: "District Complaints", label: "District Complaints", icon: Layers },
  { id: "Escalations & High Priority", label: "Escalations & Priority", icon: AlertOctagon },
  { id: "Department Performance", label: "Department Performance", icon: Building2 },
  { id: "Officers Directory", label: "Officers Directory", icon: Users },
  { id: "District Analytics", label: "District Analytics", icon: PieChart },
  { id: "Notifications", label: "Notifications", icon: Bell },
  { id: "Profile & Security", label: "Profile & Security", icon: UserRound },
];

function DistrictAuthorityDashboard({ user, onBack, onLogout, onUserUpdate }) {
  const [activeTab, setActiveTab] = useState("Overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { unreadCount, setUnreadCount } = useUnreadNotifications();

  const [overview, setOverview] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [filters, setFilters] = useState({
    search: "",
    department: "All",
    status: "All",
    priority: "All",
    escalatedOnly: false,
    overdue: false,
    page: 1,
  });

  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [priorityTarget, setPriorityTarget] = useState(null);
  const [priorityForm, setPriorityForm] = useState({ priority: "High", dueDate: "" });

  const [reassignTarget, setReassignTarget] = useState(null);
  const [reassignForm, setReassignForm] = useState({ officerId: "", remarks: "" });

  const [actionTarget, setActionTarget] = useState(null);
  const [actionType, setActionType] = useState("escalate_to_admin");
  const [actionText, setActionText] = useState("");

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const loadOverview = useCallback(async () => {
    try {
      const res = await API.get("/authority/district/overview");
      setOverview(res.data);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load district overview.",
      });
    }
  }, []);

  const loadOfficers = useCallback(async () => {
    try {
      const res = await API.get("/authority/district/officers");
      setOfficers(res.data.officers || []);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load district officers.",
      });
    }
  }, []);

  const loadComplaints = useCallback(async (custom) => {
    const active = custom || filters;
    const effectiveEscalated =
      activeTab === "Escalations & High Priority" ? true : active.escalatedOnly;
    try {
      setLoading(true);
      const params = { page: active.page, limit: 10 };
      if (active.search.trim()) params.search = active.search.trim();
      if (active.department !== "All") params.department = active.department;
      if (active.status !== "All") params.status = active.status;
      if (active.priority !== "All") params.priority = active.priority;
      if (effectiveEscalated) params.escalatedOnly = "true";
      if (active.overdue) params.overdue = "true";

      const res = await API.get("/authority/district/complaints", { params });
      setComplaints(res.data.complaints || []);
      setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load district complaints.",
      });
    } finally {
      setLoading(false);
    }
  }, [filters, activeTab]);

  const loadAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      const res = await API.get("/authority/district/analytics");
      setAnalytics(res.data);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to load district analytics.",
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
      if (activeTab === "District Complaints") loadComplaints();
      if (activeTab === "Escalations & High Priority") {
        const escalatedFilter = { ...filters, escalatedOnly: true, page: 1 };
        loadComplaints(escalatedFilter);
      }
      if (activeTab === "Officers Directory") loadOfficers();
      if (activeTab === "Department Performance") {
        loadAnalytics();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshAll = async () => {
    await Promise.all([loadOverview(), loadOfficers()]);
    if (activeTab === "District Complaints") await loadComplaints();
    if (activeTab === "Escalations & High Priority") {
      await loadComplaints({ ...filters, escalatedOnly: true, page: 1 });
    }
    if (activeTab === "Department Performance") {
      await loadAnalytics();
    }
  };

  const handlePrioritySave = async (e) => {
    e.preventDefault();
    if (!priorityTarget) return;
    setFeedback({ type: "", text: "" });
    try {
      setSubmitting(true);
      const res = await API.patch(
        `/authority/district/complaints/${priorityTarget._id}/priority`,
        priorityForm
      );
      setFeedback({ type: "success", text: res.data.message });
      setPriorityTarget(null);
      await refreshAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to update priority.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReassignSave = async (e) => {
    e.preventDefault();
    if (!reassignTarget) return;
    setFeedback({ type: "", text: "" });
    try {
      setSubmitting(true);
      const res = await API.patch(
        `/authority/district/complaints/${reassignTarget._id}/reassign`,
        reassignForm
      );
      setFeedback({ type: "success", text: res.data.message });
      setReassignTarget(null);
      setReassignForm({ officerId: "", remarks: "" });
      await refreshAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to reassign complaint.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDistrictActionSave = async (e) => {
    e.preventDefault();
    if (!actionTarget) return;
    setFeedback({ type: "", text: "" });
    try {
      setSubmitting(true);
      const payload =
        actionType === "escalate_to_admin"
          ? { action: "escalate_to_admin", reason: actionText }
          : { action: "resolve", remarks: actionText };
      const res = await API.post(
        `/authority/district/complaints/${actionTarget._id}/action`,
        payload
      );
      setFeedback({ type: "success", text: res.data.message });
      setActionTarget(null);
      setActionText("");
      await refreshAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Unable to complete district action.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const stats = overview?.stats || {};
  const departmentsList = (overview?.departmentBreakdown || []).map((d) => d._id).filter(Boolean);
  const activeOfficers = officers.filter((o) => o.accountStatus === "active");

  return (
    <div className="auth-dash theme-district">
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
          <span>District Governance</span>
          <small>District: {user?.administrativeArea || "Assigned District"}</small>
        </div>

        <nav className="ad-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badge =
              item.id === "Escalations & High Priority" && stats.escalatedCount > 0
                ? stats.escalatedCount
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
            <div className="ad-avatar">{user?.name?.charAt(0)?.toUpperCase() || "D"}</div>
            <div>
              <strong>{user?.name || "District Authority"}</strong>
              <small>District Authority</small>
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
              <div className="ad-breadcrumb">NagrikX / District Authority Portal</div>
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
              District: {user?.administrativeArea || "Unassigned"}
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
                  <span className="ad-eyebrow"><Building2 size={14} /> DISTRICT COMMAND</span>
                  <h2>District Overview · {user?.administrativeArea || "District"}</h2>
                  <p>
                    Monitor cross-department grievance performance, resolve escalated civic matters,
                    identify recurring hotspot zones, and escalate critical systemic issues to Platform Admin.
                  </p>
                  <div className="ad-banner-actions">
                    <button className="ad-btn-primary" onClick={() => setActiveTab("Escalations & High Priority")}>
                      <AlertOctagon size={15} /> Escalations ({stats.escalatedCount ?? 0})
                    </button>
                    <button className="ad-btn-secondary" onClick={() => setActiveTab("District Analytics")}>
                      <PieChart size={15} /> View District Analytics
                    </button>
                  </div>
                </div>
                <div className="ad-banner-icon"><Building2 size={44} /></div>
              </section>

              <section className="ad-kpi-grid">
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon purple"><Layers size={19} /></span></div>
                  <span>District Complaints</span>
                  <strong>{stats.totalComplaints ?? 0}</strong>
                  <small>{stats.pendingCount ?? 0} pending · {stats.inProgressCount ?? 0} active</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon red"><AlertOctagon size={19} /></span></div>
                  <span>Escalated Cases</span>
                  <strong>{stats.escalatedCount ?? 0}</strong>
                  <small>{stats.highPriorityCount ?? 0} high/critical priority</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon amber"><Clock size={19} /></span></div>
                  <span>Overdue SLA</span>
                  <strong>{stats.overdueCount ?? 0}</strong>
                  <small>Past target completion</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon blue"><Users size={19} /></span></div>
                  <span>District Officers</span>
                  <strong>{stats.officerCount ?? 0}</strong>
                  <small>Senior & Field Officers</small>
                </div>
                <div className="ad-kpi-card">
                  <div className="ad-kpi-top"><span className="ad-kpi-icon green"><CheckCircle2 size={19} /></span></div>
                  <span>Resolved</span>
                  <strong>{stats.resolvedCount ?? 0}</strong>
                  <small>Verified closures</small>
                </div>
              </section>

              {(stats.escalatedCount > 0 || stats.overdueCount > 0) && (
                <section className="ad-action-callout">
                  <div>
                    <strong>District Intervention Needed</strong>
                    <p>
                      {stats.escalatedCount > 0
                        ? `${stats.escalatedCount} escalated complaint(s) require district review or reassignment. `
                        : ""}
                      {stats.overdueCount > 0
                        ? `${stats.overdueCount} district grievance(s) are currently past SLA deadlines.`
                        : ""}
                    </p>
                  </div>
                  <button
                    className="ad-btn-primary"
                    onClick={() => setActiveTab("Escalations & High Priority")}
                  >
                    <AlertOctagon size={15} /> Open Escalations
                  </button>
                </section>
              )}

              <div className="ad-grid-2">
                <section className="ad-card">
                  <div className="ad-card-header">
                    <div>
                      <h3>Department Load in District</h3>
                      <p>Cross-department comparison within {user?.administrativeArea}.</p>
                    </div>
                    <button className="ad-btn-secondary ad-btn-sm" onClick={() => setActiveTab("Department Performance")}>
                      Full Breakdown
                    </button>
                  </div>

                  {!overview?.departmentBreakdown?.length ? (
                    <div className="ad-empty"><p>No department complaint records in this district yet.</p></div>
                  ) : (
                    overview.departmentBreakdown.map((dept) => {
                      const pct = dept.total ? Math.round((dept.resolved / dept.total) * 100) : 0;
                      return (
                        <div className="ad-bar-row" key={dept._id || "Unassigned"}>
                          <div className="ad-bar-label">
                            <span>{dept._id || "Unassigned"} ({dept.total})</span>
                            <span>{pct}% resolved · {dept.escalated} escalated</span>
                          </div>
                          <div className="ad-bar-track">
                            <div className="ad-bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </section>

                <section className="ad-card">
                  <div className="ad-card-header">
                    <div>
                      <h3><Flame size={16} style={{ verticalAlign: "middle", marginRight: 5 }} /> Civic Hotspot Locations</h3>
                      <p>Areas with the highest volume of reported grievances.</p>
                    </div>
                  </div>

                  {!overview?.hotspotAreas?.length ? (
                    <div className="ad-empty"><p>No recurring location hotspots detected yet.</p></div>
                  ) : (
                    <div className="ad-timeline">
                      {overview.hotspotAreas.map((spot) => (
                        <div className="ad-timeline-item" key={spot._id || "unknown"}>
                          <div className="ad-timeline-top">
                            <strong>{spot._id || "Unspecified area"}</strong>
                            <span className="ad-badge badge-review">{spot.count} reports</span>
                          </div>
                          <p>{spot.unresolved} unresolved · {spot.escalated} escalated</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}

          {(activeTab === "District Complaints" || activeTab === "Escalations & High Priority") && (
            <section className="ad-card">
              <div className="ad-card-header">
                <div>
                  <h3>
                    {activeTab === "Escalations & High Priority"
                      ? "Escalated & High-Priority Triage"
                      : "District Grievance Register"}
                  </h3>
                  <p>
                    Strictly scoped to {user?.administrativeArea || "your district"} across all departments.
                  </p>
                </div>
              </div>

              <div className="ad-filters">
                <div className="ad-search-box">
                  <Search size={16} />
                  <input
                    placeholder="Search ID, title, department, or area..."
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
                  />
                </div>

                <select
                  className="ad-select"
                  value={filters.department}
                  onChange={(e) => setFilters({ ...filters, department: e.target.value, page: 1 })}
                >
                  <option value="All">All Departments</option>
                  {departmentsList.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>

                {activeTab === "District Complaints" && (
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

                <label className="ad-checkbox-chip">
                  <input
                    type="checkbox"
                    checked={filters.overdue}
                    onChange={(e) => setFilters({ ...filters, overdue: e.target.checked, page: 1 })}
                  />
                  Overdue
                </label>

                <button
                  className="ad-btn-primary"
                  onClick={() =>
                    loadComplaints(
                      activeTab === "Escalations & High Priority"
                        ? { ...filters, escalatedOnly: true, page: 1 }
                        : { ...filters, escalatedOnly: false, page: 1 }
                    )
                  }
                >
                  Apply
                </button>
              </div>

              {loading ? (
                <div className="ad-empty"><p>Loading district records...</p></div>
              ) : complaints.length === 0 ? (
                <div className="ad-empty">
                  <Layers size={34} />
                  <h4>No complaints found</h4>
                  <p>No records match the current district filter criteria.</p>
                </div>
              ) : (
                <>
                  <div className="ad-table-wrap">
                    <table className="ad-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Grievance & Dept</th>
                          <th>Location</th>
                          <th>Officer</th>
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
                                <small style={{ color: "#7b7492" }}>{c.assignedDepartment}</small>
                              </td>
                              <td>{c.location?.address}</td>
                              <td>{c.assignedOfficer?.name || "Unassigned"}</td>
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
                                    Inspect
                                  </button>
                                  {!closed && (
                                    <>
                                      <button
                                        className="ad-btn-secondary ad-btn-sm"
                                        onClick={() => {
                                          setPriorityTarget(c);
                                          setPriorityForm({
                                            priority: c.priority || "Medium",
                                            dueDate: c.dueDate ? new Date(c.dueDate).toISOString().slice(0, 10) : "",
                                          });
                                        }}
                                      >
                                        <SlidersHorizontal size={13} /> Priority
                                      </button>
                                      <button
                                        className="ad-btn-primary ad-btn-sm"
                                        onClick={() => {
                                          setReassignTarget(c);
                                          setReassignForm({
                                            officerId: c.assignedOfficer?._id || "",
                                            remarks: "",
                                          });
                                        }}
                                      >
                                        <UserCheck size={13} /> Assign
                                      </button>
                                      <button
                                        className="ad-btn-danger ad-btn-sm"
                                        onClick={() => {
                                          setActionTarget(c);
                                          setActionType("escalate_to_admin");
                                          setActionText("");
                                        }}
                                      >
                                        <ArrowUpRight size={13} /> Admin Escalate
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

          {activeTab === "Department Performance" && (
            <section className="ad-card">
              <div className="ad-card-header">
                <div>
                  <h3>Department-Wise Performance</h3>
                  <p>Resolution throughput and escalations across departments in {user?.administrativeArea}.</p>
                </div>
              </div>

              {!analytics?.byDepartment?.length ? (
                <div className="ad-empty"><p>No department performance data available yet.</p></div>
              ) : (
                <div className="ad-table-wrap">
                  <table className="ad-table">
                    <thead>
                      <tr>
                        <th>Department</th>
                        <th>Total Complaints</th>
                        <th>Resolved</th>
                        <th>Escalated</th>
                        <th>Resolution Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.byDepartment.map((d) => {
                        const rate = d.total ? Math.round((d.resolved / d.total) * 100) : 0;
                        return (
                          <tr key={d._id || "Unassigned"}>
                            <td><strong>{d._id || "Unassigned"}</strong></td>
                            <td>{d.total}</td>
                            <td>{d.resolved}</td>
                            <td style={{ color: d.escalated > 0 ? "#c43b3b" : "inherit", fontWeight: 700 }}>
                              {d.escalated}
                            </td>
                            <td><strong>{rate}%</strong></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === "Officers Directory" && (
            <section className="ad-card">
              <div className="ad-card-header">
                <div>
                  <h3>District Officers Directory</h3>
                  <p>Senior Officers and Field Officers operating within {user?.administrativeArea}.</p>
                </div>
              </div>

              {officers.length === 0 ? (
                <div className="ad-empty">
                  <Users size={34} />
                  <h4>No officers in district</h4>
                  <p>Authorities invited for this district will appear here.</p>
                </div>
              ) : (
                <div className="ad-table-wrap">
                  <table className="ad-table">
                    <thead>
                      <tr>
                        <th>Officer</th>
                        <th>Role</th>
                        <th>Department</th>
                        <th>Reports To</th>
                        <th>Status</th>
                        <th>Assigned</th>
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
                          <td style={{ textTransform: "capitalize" }}>{o.role?.replace(/_/g, " ")}</td>
                          <td>{o.department || "N/A"}</td>
                          <td>{o.reportsTo?.name || "—"}</td>
                          <td>
                            <span className={`ad-badge ${o.accountStatus === "active" ? "badge-resolved" : "badge-rejected"}`}>
                              {o.accountStatus}
                            </span>
                          </td>
                          <td>{o.metrics?.totalAssigned ?? 0}</td>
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

          {activeTab === "District Analytics" && (
            <ReportsAnalyticsPanel
              role="district_authority"
              departments={departmentsList}
              title="District Analytics & Map Distribution"
              subtitle={`District-scoped trends, SLA metrics, officer performance, map, and CSV exports for ${user?.administrativeArea || "your district"}.`}
            />
          )}

          {activeTab === "Notifications" && (
            <NotificationCenterPanel
              onCountChange={setUnreadCount}
              onNavigateRoute={(route) => setActiveTab(route || "District Complaints")}
            />
          )}

          {activeTab === "Profile & Security" && (
            <AccountProfilePanel user={user} onUserUpdate={onUserUpdate} />
          )}
        </main>

        <footer className="ad-footer">
          <span>© 2026 NagrikX District Governance</span>
          <span>Jurisdiction-Enforced Civic Oversight</span>
        </footer>
      </div>

      <ComplaintDetailModal
        complaint={selectedComplaint}
        onClose={() => setSelectedComplaint(null)}
        renderActions={(c) =>
          !["Verified Resolved", "Resolved", "Rejected"].includes(c.status) ? (
            <div className="ad-actions-row">
              <button
                className="ad-btn-success ad-btn-sm"
                onClick={() => {
                  setSelectedComplaint(null);
                  setActionTarget(c);
                  setActionType("resolve");
                  setActionText("");
                }}
              >
                <CheckCircle2 size={14} /> Mark District Resolved
              </button>
              <button
                className="ad-btn-danger ad-btn-sm"
                onClick={() => {
                  setSelectedComplaint(null);
                  setActionTarget(c);
                  setActionType("escalate_to_admin");
                  setActionText("");
                }}
              >
                <ArrowUpRight size={14} /> Escalate to Admin
              </button>
            </div>
          ) : null
        }
      />

      {priorityTarget && (
        <div className="ad-modal-backdrop" role="dialog" aria-modal="true">
          <div className="ad-modal" style={{ maxWidth: 480 }}>
            <div className="ad-modal-header">
              <h3>Update Priority & SLA · {priorityTarget.complaintId}</h3>
              <button className="ad-btn-secondary ad-btn-sm" onClick={() => setPriorityTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <form className="ad-modal-body" onSubmit={handlePrioritySave}>
              <div className="ad-field">
                <label htmlFor="dist-prio">Priority Level</label>
                <select
                  id="dist-prio"
                  className="ad-select"
                  value={priorityForm.priority}
                  onChange={(e) => setPriorityForm({ ...priorityForm, priority: e.target.value })}
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
              <div className="ad-field">
                <label htmlFor="dist-due">Target Due Date</label>
                <input
                  id="dist-due"
                  type="date"
                  className="ad-input"
                  value={priorityForm.dueDate}
                  onChange={(e) => setPriorityForm({ ...priorityForm, dueDate: e.target.value })}
                />
              </div>
              <div className="ad-actions-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="ad-btn-secondary" onClick={() => setPriorityTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="ad-btn-primary" disabled={submitting}>
                  {submitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reassignTarget && (
        <div className="ad-modal-backdrop" role="dialog" aria-modal="true">
          <div className="ad-modal" style={{ maxWidth: 500 }}>
            <div className="ad-modal-header">
              <h3>Assign Officer in District · {reassignTarget.complaintId}</h3>
              <button className="ad-btn-secondary ad-btn-sm" onClick={() => setReassignTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <form className="ad-modal-body" onSubmit={handleReassignSave}>
              <div className="ad-field">
                <label htmlFor="dist-off">Select District Officer</label>
                <select
                  id="dist-off"
                  className="ad-select"
                  value={reassignForm.officerId}
                  onChange={(e) => setReassignForm({ ...reassignForm, officerId: e.target.value })}
                  required
                >
                  <option value="">-- Select active officer --</option>
                  {activeOfficers.map((o) => (
                    <option key={o._id} value={o._id}>
                      {o.name} ({o.role?.replace(/_/g, " ")} · {o.department})
                    </option>
                  ))}
                </select>
              </div>
              <div className="ad-field">
                <label htmlFor="dist-rem">Directive / Assignment Note (Optional)</label>
                <textarea
                  id="dist-rem"
                  className="ad-textarea"
                  value={reassignForm.remarks}
                  onChange={(e) => setReassignForm({ ...reassignForm, remarks: e.target.value })}
                  placeholder="Instructions for the assigned officer..."
                />
              </div>
              <div className="ad-actions-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="ad-btn-secondary" onClick={() => setReassignTarget(null)}>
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

      {actionTarget && (
        <div className="ad-modal-backdrop" role="dialog" aria-modal="true">
          <div className="ad-modal" style={{ maxWidth: 500 }}>
            <div className="ad-modal-header">
              <h3>
                {actionType === "escalate_to_admin"
                  ? `Escalate to Platform Admin · ${actionTarget.complaintId}`
                  : `District Resolution · ${actionTarget.complaintId}`}
              </h3>
              <button className="ad-btn-secondary ad-btn-sm" onClick={() => setActionTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <form className="ad-modal-body" onSubmit={handleDistrictActionSave}>
              <div className="ad-field">
                <label htmlFor="dist-act-type">Action</label>
                <select
                  id="dist-act-type"
                  className="ad-select"
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value)}
                >
                  <option value="escalate_to_admin">Escalate Serious Unresolved Matter to Admin</option>
                  <option value="resolve">Record District Resolution & Close</option>
                </select>
              </div>
              <div className="ad-field">
                <label htmlFor="dist-act-text">
                  {actionType === "escalate_to_admin" ? "Escalation Reason" : "Resolution Remarks"}
                </label>
                <textarea
                  id="dist-act-text"
                  className="ad-textarea"
                  value={actionText}
                  onChange={(e) => setActionText(e.target.value)}
                  placeholder="Enter official district remarks..."
                  required
                />
              </div>
              <div className="ad-actions-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="ad-btn-secondary" onClick={() => setActionTarget(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className={actionType === "escalate_to_admin" ? "ad-btn-danger" : "ad-btn-success"}
                  disabled={submitting}
                >
                  {submitting ? "Submitting..." : "Confirm Action"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default DistrictAuthorityDashboard;
