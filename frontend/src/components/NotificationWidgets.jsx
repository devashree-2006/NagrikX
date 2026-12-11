import { useState, useEffect, useCallback } from "react";
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Mail,
} from "lucide-react";
import API from "../api/axios";
import { formatDateTime } from "../utils/complaintFormat";

export function NotificationBellButton({ unreadCount = 0, onClick }) {
  return (
    <button
      type="button"
      className="notif-bell-btn"
      onClick={onClick}
      aria-label={`Notifications (${unreadCount} unread)`}
      title="Notifications"
    >
      <Bell size={18} />
      {unreadCount > 0 && (
        <span className="notif-bell-count">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </button>
  );
}

export function NotificationCenterPanel({ onNavigateRoute, onCountChange }) {
  const [notifications, setNotifications] = useState([]);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState({ type: "", text: "" });

  const loadNotifications = useCallback(
    async (nextFilter = filter, nextPage = page) => {
      try {
        setLoading(true);
        const res = await API.get("/notifications", {
          params: { filter: nextFilter, page: nextPage, limit: 12 },
        });
        setNotifications(res.data.notifications || []);
        setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
        const nextUnread = res.data.unreadCount || 0;
        setUnreadCount(nextUnread);
        if (onCountChange) onCountChange(nextUnread);
      } catch (err) {
        setNotice({
          type: "error",
          text: err.response?.data?.message || "Unable to load notifications.",
        });
      } finally {
        setLoading(false);
      }
    },
    [filter, page, onCountChange]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      loadNotifications();
    }, 0);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleMarkRead = async (id) => {
    try {
      const res = await API.patch(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, isRead: true, readAt: new Date() } : n))
      );
      const nextUnread = res.data.unreadCount ?? 0;
      setUnreadCount(nextUnread);
      if (onCountChange) onCountChange(nextUnread);
      window.dispatchEvent(new Event("nagrikx:notifications-updated"));
    } catch (err) {
      setNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to mark notification as read.",
      });
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await API.patch("/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      if (onCountChange) onCountChange(0);
      window.dispatchEvent(new Event("nagrikx:notifications-updated"));
      setNotice({ type: "success", text: "All notifications marked as read." });
    } catch (err) {
      setNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to mark all as read.",
      });
    }
  };

  return (
    <section className="notif-panel-card">
      <div className="notif-panel-head">
        <div>
          <h3>Notifications</h3>
          <p>
            {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}
          </p>
        </div>

        <div className="notif-head-actions">
          <div className="notif-filter-group">
            {["all", "unread", "read"].map((tab) => (
              <button
                key={tab}
                type="button"
                className={`notif-filter-pill ${filter === tab ? "active" : ""}`}
                onClick={() => {
                  setFilter(tab);
                  setPage(1);
                  loadNotifications(tab, 1);
                }}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="notif-sec-btn"
            onClick={() => loadNotifications(filter, page)}
          >
            <RefreshCw size={13} /> Refresh
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              className="notif-pri-btn"
              onClick={handleMarkAllRead}
            >
              <CheckCheck size={14} /> Mark All Read
            </button>
          )}
        </div>
      </div>

      {notice.text && (
        <div className={`notif-alert ${notice.type}`}>
          {notice.type === "success" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          {notice.text}
        </div>
      )}

      {loading ? (
        <div className="notif-empty"><p>Loading notifications...</p></div>
      ) : notifications.length === 0 ? (
        <div className="notif-empty">
          <Bell size={32} />
          <h4>No {filter === "all" ? "" : filter} notifications</h4>
          <p>You will receive updates here for complaint activity and escalations.</p>
        </div>
      ) : (
        <>
          <div className="notif-list">
            {notifications.map((n) => (
              <article
                key={n._id}
                className={`notif-item ${n.isRead ? "read" : "unread"}`}
              >
                <div className="notif-item-main">
                  <div className="notif-item-top">
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {!n.isRead && <span className="notif-unread-dot" />}
                      <strong>{n.title}</strong>
                    </div>
                    <small>{formatDateTime(n.createdAt)}</small>
                  </div>
                  <p>{n.message}</p>
                </div>

                <div className="notif-item-actions">
                  {n.actionRoute && onNavigateRoute && (
                    <button
                      type="button"
                      className="notif-sec-btn"
                      onClick={() => {
                        if (!n.isRead) handleMarkRead(n._id);
                        onNavigateRoute(n.actionRoute, n);
                      }}
                    >
                      Open <ArrowRight size={12} />
                    </button>
                  )}
                  {!n.isRead && (
                    <button
                      type="button"
                      className="notif-sec-btn"
                      onClick={() => handleMarkRead(n._id)}
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="notif-pagination">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="notif-sec-btn"
                disabled={pagination.page <= 1}
                onClick={() => {
                  const next = pagination.page - 1;
                  setPage(next);
                  loadNotifications(filter, next);
                }}
              >
                Previous
              </button>
              <button
                type="button"
                className="notif-sec-btn"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => {
                  const next = pagination.page + 1;
                  setPage(next);
                  loadNotifications(filter, next);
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

export function NotificationPreferencesCard({ user, onUserUpdate }) {
  const initial = user?.notificationPreferences || {};
  const [prefs, setPrefs] = useState({
    emailStatusUpdates: initial.emailStatusUpdates !== false,
    emailAssignments: initial.emailAssignments !== false,
    emailEscalations: initial.emailEscalations !== false,
    emailInfoRequests: initial.emailInfoRequests !== false,
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  const handleSave = async (e) => {
    e.preventDefault();
    setMsg({ type: "", text: "" });
    try {
      setSaving(true);
      const res = await API.put("/auth/notification-preferences", prefs);
      setMsg({ type: "success", text: res.data.message });
      if (onUserUpdate && res.data.user) {
        onUserUpdate(res.data.user);
      }
    } catch (err) {
      setMsg({
        type: "error",
        text: err.response?.data?.message || "Unable to save preferences.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="notif-panel-card" style={{ marginTop: 18 }}>
      <div className="notif-panel-head" style={{ marginBottom: 12 }}>
        <div>
          <h3>
            <Mail size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
            Email Notification Preferences
          </h3>
          <p>
            Manage optional lifecycle emails. In-app notifications and security emails always remain active.
          </p>
        </div>
      </div>

      {msg.text && (
        <div className={`notif-alert ${msg.type}`}>
          {msg.type === "success" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          {msg.text}
        </div>
      )}

      <form onSubmit={handleSave} className="notif-pref-list">
        <label className="notif-pref-row">
          <input
            type="checkbox"
            checked={prefs.emailStatusUpdates}
            onChange={(e) =>
              setPrefs({ ...prefs, emailStatusUpdates: e.target.checked })
            }
          />
          <div>
            <strong>Complaint Submission & Status Emails</strong>
            <small>Confirmation on filing, verification, resolution, and reopening.</small>
          </div>
        </label>

        <label className="notif-pref-row">
          <input
            type="checkbox"
            checked={prefs.emailAssignments}
            onChange={(e) =>
              setPrefs({ ...prefs, emailAssignments: e.target.checked })
            }
          />
          <div>
            <strong>Assignment & Reassignment Emails</strong>
            <small>Updates when an officer is assigned or reassigned to a complaint.</small>
          </div>
        </label>

        <label className="notif-pref-row">
          <input
            type="checkbox"
            checked={prefs.emailInfoRequests}
            onChange={(e) =>
              setPrefs({ ...prefs, emailInfoRequests: e.target.checked })
            }
          />
          <div>
            <strong>Additional Information Request Emails</strong>
            <small>Alerts when clarifications are requested or provided.</small>
          </div>
        </label>

        <label className="notif-pref-row">
          <input
            type="checkbox"
            checked={prefs.emailEscalations}
            onChange={(e) =>
              setPrefs({ ...prefs, emailEscalations: e.target.checked })
            }
          />
          <div>
            <strong>Escalation & SLA Alert Emails</strong>
            <small>Notifications for approaching SLA deadlines or escalations.</small>
          </div>
        </label>

        <div>
          <button type="submit" className="notif-pri-btn" disabled={saving}>
            {saving ? "Saving..." : "Save Email Preferences"}
          </button>
        </div>
      </form>
    </section>
  );
}
