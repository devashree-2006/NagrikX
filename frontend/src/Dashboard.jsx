
import { useState } from "react";
import {
  LayoutDashboard,
  FileText,
  PlusCircle,
  Bell,
  UserRound,
  Settings,
  LogOut,
  Search,
  Menu,
  X,
  Clock3,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  ArrowRight,
  Sparkles,
  MapPin,
  CalendarDays,
  ChevronDown,
  ShieldCheck,
  MessageSquare,
} from "lucide-react";
import "./Dashboard.css";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My Complaints", icon: FileText },
  { label: "Submit Complaint", icon: PlusCircle },
  { label: "Notifications", icon: Bell },
  { label: "My Profile", icon: UserRound },
];

const stats = [
  {
    label: "Total Complaints",
    value: "—",
    description: "All your submissions",
    icon: FileText,
    color: "stat-purple",
  },
  {
    label: "Pending",
    value: "—",
    description: "Awaiting review",
    icon: Clock3,
    color: "stat-orange",
  },
  {
    label: "In Progress",
    value: "—",
    description: "Being addressed",
    icon: AlertCircle,
    color: "stat-blue",
  },
  {
    label: "Resolved",
    value: "—",
    description: "Successfully closed",
    icon: CheckCircle2,
    color: "stat-green",
  },
];

function Dashboard({ user, onBack }) {
  const [activePage, setActivePage] = useState("Overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const selectPage = (page) => {
    setActivePage(page);
    setSidebarOpen(false);
  };

  const renderContent = () => {
    if (activePage === "Overview") {
      return (
        <>
          <section className="welcome-banner">
            <div>
              <span className="welcome-label">
                <Sparkles size={14} /> YOUR CITIZEN SPACE
              </span>
              <h2>Welcome to NagrikX!</h2>
              <p>
                Your voice matters. Stay informed and take action for a
                better community.
              </p>
              <button
                className="dash-primary-btn"
                onClick={() => selectPage("Submit Complaint")}
              >
                Submit a Complaint <ArrowRight size={16} />
              </button>
            </div>
            <div className="welcome-art">
              <div className="welcome-art-circle">
                <ShieldCheck size={55} />
              </div>
              <span className="art-sparkle sparkle-one">✦</span>
              <span className="art-sparkle sparkle-two">✧</span>
            </div>
          </section>

          <div className="dash-section-heading">
            <div>
              <h3>Complaint Overview</h3>
              <p>A summary of your grievance activity.</p>
            </div>
            <span className="dash-period">
              <CalendarDays size={14} /> All time
            </span>
          </div>

          <section className="stats-grid">
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <article className="stat-card" key={stat.label}>
                  <div className="stat-top">
                    <span className={`stat-icon ${stat.color}`}>
                      <Icon size={20} />
                    </span>
                    <ArrowUpRight size={16} className="stat-arrow" />
                  </div>
                  <p>{stat.label}</p>
                  <h3>{stat.value}</h3>
                  <small>{stat.description}</small>
                </article>
              );
            })}
          </section>

          <div className="dash-section-heading recent-heading">
            <div>
              <h3>Recent Complaints</h3>
              <p>Keep track of your submitted grievances.</p>
            </div>
            <button
              className="dash-text-btn"
              onClick={() => selectPage("My Complaints")}
            >
              View all <ArrowRight size={15} />
            </button>
          </div>

          <section className="complaint-table-card">
            <div className="table-toolbar">
              <div className="table-title">
                <FileText size={18} />
                <strong>Your complaints</strong>
              </div>
              <button
                className="dash-filter-btn"
                onClick={() => selectPage("My Complaints")}
              >
                View complaints
              </button>
            </div>
            <div className="empty-state">
              <div className="empty-icon">
                <FileText size={29} />
              </div>
              <h3>No complaints yet</h3>
              <p>
                When you submit a grievance, its details and status will
                appear here.
              </p>
              <button
                className="dash-primary-btn"
                onClick={() => selectPage("Submit Complaint")}
              >
                <PlusCircle size={16} /> Raise your first complaint
              </button>
            </div>
          </section>
        </>
      );
    }

    if (activePage === "My Complaints") {
      return (
        <section className="page-card">
          <div className="dash-section-heading">
            <div>
              <h3>My Complaints</h3>
              <p>View and track all your submitted grievances.</p>
            </div>
            <button
              className="dash-primary-btn"
              onClick={() => selectPage("Submit Complaint")}
            >
              <PlusCircle size={16} /> New Complaint
            </button>
          </div>
          <div className="empty-state">
            <div className="empty-icon"><FileText size={29} /></div>
            <h3>No complaints found</h3>
            <p>Your complaint history will appear here after submission.</p>
          </div>
        </section>
      );
    }

    if (activePage === "Submit Complaint") {
      return (
        <section className="page-card">
          <div className="dash-section-heading">
            <div>
              <h3>Submit a Complaint</h3>
              <p>Tell us about the issue affecting your community.</p>
            </div>
            <span className="form-step-label">NEW SUBMISSION</span>
          </div>

          <div className="form-notice">
            <Sparkles size={18} />
            <div>
              <strong>AI-assisted grievance management</strong>
              <p>
                Your complaint will be analysed and routed to the relevant
                department once the AI service is connected.
              </p>
            </div>
          </div>

          <form className="complaint-form" onSubmit={(event) => event.preventDefault()}>
            <div className="form-field">
              <label htmlFor="complaint-title">Complaint title</label>
              <input
                id="complaint-title"
                placeholder="Briefly describe your issue"
                required
              />
            </div>

            <div className="form-row">
              <div className="form-field">
                <label htmlFor="category">Complaint category</label>
                <select id="category" defaultValue="" required>
                  <option value="" disabled>Select a category</option>
                  <option>Roads and Infrastructure</option>
                  <option>Water Supply</option>
                  <option>Electricity</option>
                  <option>Sanitation and Waste</option>
                  <option>Public Safety</option>
                  <option>Other</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="location">Location</label>
                <input
                  id="location"
                  placeholder="Enter area or locality"
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="description">Complaint description</label>
              <textarea
                id="description"
                rows="5"
                placeholder="Explain the issue in detail..."
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="attachment">Supporting attachment (optional)</label>
              <input id="attachment" type="file" accept="image/*,.pdf" />
              <small>Attach a relevant image or document if available.</small>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="dash-secondary-btn"
                onClick={() => selectPage("Overview")}
              >
                Cancel
              </button>
              <button type="submit" className="dash-primary-btn" disabled>
                Submit Complaint <ArrowRight size={16} />
              </button>
            </div>
            <p className="form-helper">
              <ShieldCheck size={14} /> Submission will be enabled after
              backend integration.
            </p>
          </form>
        </section>
      );
    }

    if (activePage === "Notifications") {
      return (
        <section className="page-card">
          <div className="dash-section-heading">
            <div>
              <h3>Notifications</h3>
              <p>Updates about your complaints and account.</p>
            </div>
          </div>
          <div className="empty-state">
            <div className="empty-icon"><Bell size={29} /></div>
            <h3>You're all caught up</h3>
            <p>Notifications will appear here when there are updates.</p>
          </div>
        </section>
      );
    }

    if (activePage === "My Profile") {
  return (
    <section className="page-card">
      <div className="dash-section-heading">
        <div>
          <h3>My Profile</h3>
          <p>Manage your citizen account information.</p>
        </div>
      </div>

      <div className="profile-placeholder">
        <div className="profile-avatar-large">
          {user?.name?.charAt(0)?.toUpperCase() || "C"}
        </div>

        <h3>{user?.name || "Citizen"}</h3>
        <p>{user?.email || "Email not available"}</p>

        <div className="profile-details">
          <p><strong>Full Name:</strong> {user?.name || "Not available"}</p>
          <p><strong>Email:</strong> {user?.email || "Not available"}</p>
          <p><strong>Phone:</strong> {user?.phone || "Not available"}</p>
          <p><strong>Account Type:</strong> Citizen</p>
        </div>
      </div>
    </section>
  );
}

    return null;
  };

  return (
    <div className="citizen-dashboard">
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`dash-sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="dash-brand-row">
          <button className="dash-brand" onClick={onBack}>
            <span className="dash-brand-icon"><MapPin size={22} /></span>
            <span>Nagrik<span>X</span></span>
          </button>
          <button
            className="sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-caption">CITIZEN PORTAL</div>
        <nav className="sidebar-nav">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                className={`sidebar-link ${activePage === item.label ? "active" : ""}`}
                onClick={() => selectPage(item.label)}
              >
                <Icon size={19} />
                <span>{item.label}</span>
                {activePage === item.label && <span className="active-indicator" />}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <div className="help-icon"><MessageSquare size={19} /></div>
            <strong>Need assistance?</strong>
            <p>We're here to help you navigate NagrikX.</p>
            <button onClick={() => alert("Citizen support will be added in a later stage.")}>
              Get help <ArrowRight size={14} />
            </button>
          </div>
          <button className="sidebar-link" onClick={onBack}>
            <LogOut size={18} />
            <span>Back to Home</span>
          </button>
        </div>
      </aside>

      <div className="dash-main">
        <header className="dash-topbar">
          <div className="topbar-left">
            <button
              className="mobile-sidebar-toggle"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </button>
            <div>
              <div className="breadcrumb">NagrikX / Citizen Portal</div>
              <h1>{activePage}</h1>
            </div>
          </div>

          <div className="topbar-actions">
            <label className="dash-search">
              <Search size={17} />
              <input
                placeholder="Search..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </label>
            <button
              className="topbar-icon-btn"
              aria-label="Notifications"
              onClick={() => selectPage("Notifications")}
            >
              <Bell size={19} />
              <span />
            </button>
            <button
              className="topbar-profile"
              onClick={() => selectPage("My Profile")}
            >
              <span className="topbar-avatar">
                {user?.name?.charAt(0)?.toUpperCase() || "C"}
              </span>

              <span className="topbar-profile-text">
                <strong>{user?.name || "Citizen"}</strong>
                <small>Citizen Account</small>
              </span>

              <ChevronDown size={15} />
            </button>
          </div>
        </header>

        <main className="dash-content">
          <div className="dash-date-line">
            <span>Citizen workspace</span>
            <span><ShieldCheck size={14} /> Secure portal preview</span>
          </div>
          {renderContent()}
          <footer className="dash-footer">
            <span>© 2026 NagrikX</span>
            <span>Your Voice. Our Action.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

export default Dashboard;
