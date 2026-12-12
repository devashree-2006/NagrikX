import { useState, useEffect, useCallback } from "react";
import { Download, AlertCircle, RefreshCw } from "lucide-react";
import API from "../api/axios";
import { TrendLineChart, HorizontalBarChart } from "./AnalyticsCharts";
import ComplaintDistributionMap from "./ComplaintDistributionMap";

const DATE_PRESETS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 Days" },
  { id: "30d", label: "Last 30 Days" },
  { id: "90d", label: "Last 90 Days" },
  { id: "year", label: "This Year" },
  { id: "all", label: "All Time" },
  { id: "custom", label: "Custom Range" },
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

function ReportsAnalyticsPanel({
  role = "admin",
  departments = [],
  title = "Reports & Analytics",
  subtitle = "Database-backed civic grievance metrics, trends, and CSV exports.",
}) {
  const [filters, setFilters] = useState({
    preset: "30d",
    dateFrom: "",
    dateTo: "",
    granularity: "auto",
    status: "All",
    category: "All",
    department: "All",
    administrativeArea: "",
  });

  const [report, setReport] = useState(null);
  const [mapData, setMapData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exportingType, setExportingType] = useState("");
  const [error, setError] = useState("");

  const buildParams = useCallback((f) => {
    const params = { preset: f.preset, granularity: f.granularity };
    if (f.preset === "custom") {
      if (f.dateFrom) params.dateFrom = f.dateFrom;
      if (f.dateTo) params.dateTo = f.dateTo;
    }
    if (f.status !== "All") params.status = f.status;
    if (f.category !== "All") params.category = f.category;
    if (role !== "senior_officer" && f.department !== "All") {
      params.department = f.department;
    }
    if (role === "admin" && f.administrativeArea.trim()) {
      params.administrativeArea = f.administrativeArea.trim();
    }
    return params;
  }, [role]);

  const loadAnalytics = useCallback(
    async (customFilters) => {
      const active = customFilters || filters;
      setError("");

      if (
        active.preset === "custom" &&
        active.dateFrom &&
        active.dateTo &&
        active.dateFrom > active.dateTo
      ) {
        setError("Start date cannot be after end date.");
        return;
      }

      try {
        setLoading(true);
        const params = buildParams(active);
        const [repRes, mapRes] = await Promise.all([
          API.get("/analytics/reports", { params }),
          API.get("/analytics/map", { params }),
        ]);
        setReport(repRes.data);
        setMapData(mapRes.data);
      } catch (err) {
        setError(
          err.response?.data?.message || "Unable to load analytics reports."
        );
      } finally {
        setLoading(false);
      }
    },
    [filters, buildParams]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      loadAnalytics();
    }, 0);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePresetClick = (presetId) => {
    const next = { ...filters, preset: presetId };
    setFilters(next);
    if (presetId !== "custom") {
      loadAnalytics(next);
    }
  };

  const handleExportCsv = async (type) => {
    setError("");
    try {
      setExportingType(type);
      const params = { ...buildParams(filters), type };
      const res = await API.get("/analytics/export", {
        params,
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `nagrikx-${type}-report.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err.response?.data?.message || `Unable to export ${type} CSV report.`
      );
    } finally {
      setExportingType("");
    }
  };

  const s = report?.summary || {};
  const trends = report?.trends || [];
  const authorityRows = report?.authorityPerformance || [];

  return (
    <div className="analytics-shell">
      <section className="analytics-card">
        <div className="analytics-header">
          <div>
            <h3>{title}</h3>
            <p>{subtitle}</p>
          </div>
          <div className="analytics-export-row">
            {[
              { type: "summary", label: "Summary CSV" },
              { type: "departments", label: "Departments CSV" },
              { type: "categories", label: "Categories CSV" },
              { type: "authorities", label: "Authorities CSV" },
              { type: "sla", label: "SLA & Escalations CSV" },
            ].map((btn) => (
              <button
                key={btn.type}
                type="button"
                className="admin-secondary-btn admin-btn-sm"
                disabled={Boolean(exportingType)}
                onClick={() => handleExportCsv(btn.type)}
              >
                <Download size={13} />
                {exportingType === btn.type ? "Exporting..." : btn.label}
              </button>
            ))}
          </div>
        </div>

        <div className="analytics-preset-row">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`analytics-preset-btn ${filters.preset === p.id ? "active" : ""}`}
              onClick={() => handlePresetClick(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="analytics-filter-row">
          {filters.preset === "custom" && (
            <>
              <input
                type="date"
                className="admin-input"
                aria-label="Start date"
                value={filters.dateFrom}
                onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })}
              />
              <input
                type="date"
                className="admin-input"
                aria-label="End date"
                value={filters.dateTo}
                onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })}
              />
            </>
          )}

          <select
            className="admin-select"
            aria-label="Trend granularity"
            value={filters.granularity}
            onChange={(e) => {
              const next = { ...filters, granularity: e.target.value };
              setFilters(next);
              loadAnalytics(next);
            }}
          >
            <option value="auto">Granularity: Auto</option>
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
          </select>

          <select
            className="admin-select"
            aria-label="Filter by complaint status"
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="All">All Statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="Verified">Verified</option>
            <option value="Assigned">Assigned</option>
            <option value="In Progress">In Progress</option>
            <option value="Resolution Submitted">Resolution Submitted</option>
            <option value="Escalated">Escalated</option>
            <option value="Resolved">Resolved</option>
            <option value="Rejected">Rejected</option>
          </select>

          <select
            className="admin-select"
            aria-label="Filter by complaint category"
            value={filters.category}
            onChange={(e) => setFilters({ ...filters, category: e.target.value })}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === "All" ? "All Categories" : c}
              </option>
            ))}
          </select>

          {role !== "senior_officer" && (
            <select
              className="admin-select"
              aria-label="Filter by department"
              value={filters.department}
              onChange={(e) => setFilters({ ...filters, department: e.target.value })}
            >
              <option value="All">All Departments</option>
              {departments.map((d) => (
                <option key={d._id || d} value={d.name || d}>
                  {d.name || d}
                </option>
              ))}
            </select>
          )}

          {role === "admin" && (
            <input
              className="admin-input"
              aria-label="Filter by administrative area"
              style={{ width: 145 }}
              placeholder="Area filter..."
              value={filters.administrativeArea}
              onChange={(e) =>
                setFilters({ ...filters, administrativeArea: e.target.value })
              }
            />
          )}

          <button
            type="button"
            className="admin-primary-btn admin-btn-sm"
            disabled={loading}
            onClick={() => loadAnalytics()}
          >
            <RefreshCw size={13} />
            {loading ? "Loading..." : "Apply Filters"}
          </button>
        </div>

        {error && (
          <div className="admin-message admin-error" role="alert" style={{ marginTop: 12 }}>
            <AlertCircle size={16} /> {error}
          </div>
        )}
      </section>

      <section className="analytics-kpi-grid">
        <div className="analytics-kpi">
          <span>Complaints Received</span>
          <strong>{s.total ?? 0}</strong>
          <small>In selected period</small>
        </div>
        <div className="analytics-kpi">
          <span>Pending Verification</span>
          <strong>{s.pendingVerification ?? 0}</strong>
          <small>{s.verified ?? 0} verified</small>
        </div>
        <div className="analytics-kpi">
          <span>In Progress</span>
          <strong>{s.inProgress ?? 0}</strong>
          <small>Active handling</small>
        </div>
        <div className="analytics-kpi">
          <span>Resolved</span>
          <strong>{s.resolved ?? 0}</strong>
          <small>{s.rejected ?? 0} rejected</small>
        </div>
        <div className="analytics-kpi">
          <span>Overdue</span>
          <strong style={{ color: (s.overdue ?? 0) > 0 ? "#C83E3E" : "inherit" }}>
            {s.overdue ?? 0}
          </strong>
          <small>Unresolved past SLA</small>
        </div>
        <div className="analytics-kpi">
          <span>Resolution Rate</span>
          <strong>{s.resolutionRate ?? 0}%</strong>
          <small>Avg {s.avgResolutionHours ?? 0} hrs</small>
        </div>
        <div className="analytics-kpi">
          <span>SLA Compliance</span>
          <strong>{s.slaComplianceRate ?? 0}%</strong>
          <small>On-time SLA tracking</small>
        </div>
        <div className="analytics-kpi">
          <span>Escalations by Tier</span>
          <strong>
            {s.escalatedLevel1 ?? 0} / {s.escalatedLevel2 ?? 0} / {s.escalatedLevel3 ?? 0}
          </strong>
          <small>
            Senior Officer / District / Admin ({s.escalated ?? 0} currently escalated)
          </small>
        </div>
      </section>

      <div className="analytics-grid-2">
        <TrendLineChart
          title="Complaint Volume & Resolution Performance"
          subtitle={`Submitted vs. resolved complaints by ${report?.meta?.granularity || "day"}`}
          data={trends}
          series={[
            { key: "submitted", label: "Submitted", color: "#6B4FD1" },
            { key: "resolved", label: "Resolved", color: "#1D8A5B" },
          ]}
        />
        <TrendLineChart
          title="SLA Compliance & Escalation Trends"
          subtitle="Tracks on-time completions against escalated and overdue cases"
          data={trends}
          series={[
            { key: "slaCompliant", label: "Resolved Within SLA", color: "#248CE7" },
            { key: "escalated", label: "Escalated", color: "#D97706" },
            { key: "overdue", label: "Past SLA Deadline", color: "#C83E3E" },
          ]}
        />
      </div>

      <div className="analytics-grid-2">
        <HorizontalBarChart
          title="Complaints by Status"
          rows={(report?.byStatus || []).map((r) => ({
            label: r._id,
            value: r.count,
          }))}
        />
        <HorizontalBarChart
          title="Complaints by Category"
          rows={(report?.byCategory || []).map((r) => ({
            label: r.category,
            value: r.total,
            sublabel: `${r.total} (${r.resolved} resolved)`,
          }))}
        />
        <HorizontalBarChart
          title="Complaints by Department"
          rows={(report?.byDepartment || []).map((r) => ({
            label: r.department,
            value: r.total,
            sublabel: `${r.total} · ${r.resolutionRate}% resolved · ${r.overdue} overdue`,
          }))}
        />
        <HorizontalBarChart
          title="Escalation Tier Breakdown"
          rows={(report?.escalationLevels || []).map((r) => ({
            label: r._id,
            value: r.count,
          }))}
        />
      </div>

      <section className="analytics-card">
        <div className="analytics-header">
          <div>
            <h3>Authority Workload & Performance</h3>
            <p>
              Scoped to your permitted jurisdiction. Metrics account for total caseload, SLA compliance, and reassignments.
            </p>
          </div>
        </div>

        {authorityRows.length === 0 ? (
          <div className="notif-empty"><p>No authority performance records in this scope.</p></div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Authority</th>
                  <th>Department & Area</th>
                  <th>Assigned</th>
                  <th>Resolved</th>
                  <th>Pending</th>
                  <th>Overdue</th>
                  <th>Escalated</th>
                  <th>Reassigned</th>
                  <th>Avg Time</th>
                  <th>SLA %</th>
                  <th>Resolution %</th>
                </tr>
              </thead>
              <tbody>
                {authorityRows.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.name}</strong>
                      <div style={{ fontSize: 10.5, color: "#7B7492", textTransform: "capitalize" }}>
                        {a.role?.replace(/_/g, " ")}
                      </div>
                    </td>
                    <td>{a.department} · {a.administrativeArea}</td>
                    <td><strong>{a.assignedCount}</strong></td>
                    <td>{a.resolvedCount}</td>
                    <td>{a.pendingCount}</td>
                    <td style={{ color: a.overdueCount > 0 ? "#C83E3E" : "inherit", fontWeight: 700 }}>
                      {a.overdueCount}
                    </td>
                    <td>{a.escalatedCount}</td>
                    <td>{a.reassignedCount}</td>
                    <td>{a.avgResolutionHours !== null ? `${a.avgResolutionHours}h` : "—"}</td>
                    <td>{a.slaComplianceRate !== null ? `${a.slaComplianceRate}%` : "—"}</td>
                    <td><strong>{a.resolutionRate}%</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ComplaintDistributionMap mapData={mapData} loading={loading} />
    </div>
  );
}

export default ReportsAnalyticsPanel;
