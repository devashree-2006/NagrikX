
import {
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  FileText,
  Globe2,
  MapPin,
  Menu,
  MessageSquareText,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import Auth from "./Auth";
import CitizenLogin from "./CitizenLogin";
import AdminLogin from "./AdminLogin";
import { useState, useEffect, useCallback } from "react";
import "./App.css";
import API from "./api/axios";
import Dashboard from "./Dashboard";
import AcceptAuthorityInvite from "./AcceptAuthorityInvite";
import AdminDashboard from "./AdminDashboard";
import FieldOfficerDashboard from "./FieldOfficerDashboard";
import SeniorOfficerDashboard from "./SeniorOfficerDashboard";
import DistrictAuthorityDashboard from "./DistrictAuthorityDashboard";
import { useEscapeKey } from "./hooks/useEscapeKey";

const features = [
  {
    icon: FileText,
    title: "Smart Complaint Filing",
    description:
      "Submit public grievances through a simple, guided and accessible process.",
    color: "purple",
  },
  {
    icon: BrainCircuit,
    title: "Guided Grievance Triage",
    description:
      "AI-assisted category and department suggestions with duplicate checks when enabled, plus reliable manual selection.",
    color: "blue",
  },
  {
    icon: Search,
    title: "Real-time Tracking",
    description:
      "Follow your complaint journey and stay informed about every update.",
    color: "cyan",
  },
  {
    icon: ShieldCheck,
    title: "Transparent Resolution",
    description:
      "Promote accountability through structured timelines and escalation.",
    color: "violet",
  },
];

const steps = [
  {
    number: "01",
    title: "Raise a complaint",
    description: "Describe your issue and submit it through the citizen portal.",
  },
  {
    number: "02",
    title: "Smart department routing",
    description: "Optional AI analysis and structured rules help route your issue to the right civic team.",
  },
  {
    number: "03",
    title: "Track the progress",
    description: "Your complaint is routed to the relevant department.",
  },
  {
    number: "04",
    title: "Get it resolved",
    description: "Monitor updates until your grievance is resolved.",
  },
];

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("nagrikx_user") || "null");
  } catch {
    localStorage.removeItem("nagrikx_user");
    return null;
  }
}

const normalizePath = (rawPath) => {
  const clean = String(rawPath || "/").replace(/\/+$/, "");
  return clean || "/";
};

const getActiveRoute = () => {
  const hash = String(window.location.hash || "");
  if (hash.startsWith("#/")) {
    return normalizePath(hash.slice(1).split("?")[0]);
  }
  return normalizePath(window.location.pathname);
};

const getDashboardPathForRole = (role) => {
  if (role === "admin") return "/admin-dashboard";
  if (role === "citizen") return "/citizen-dashboard";
  if (role === "officer" || role === "field_officer") return "/officer-dashboard";
  if (role === "senior_officer") return "/senior-dashboard";
  if (role === "district_authority") return "/district-dashboard";
  return "/";
};

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [trackingId, setTrackingId] = useState("");
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState("");
  const [trackingResult, setTrackingResult] = useState(null);
  const [currentPath, setCurrentPath] = useState(() => getActiveRoute());
  const [citizenInitialMode, setCitizenInitialMode] = useState("login");
  const isAuthorityInvitePage = currentPath === "/accept-authority-invite";

  const [currentUser, setCurrentUser] = useState(readStoredUser);
  const [restoringSession, setRestoringSession] = useState(
    Boolean(localStorage.getItem("nagrikx_token")) &&
      getActiveRoute() !== "/accept-authority-invite"
  );

  useEscapeKey(menuOpen, () => setMenuOpen(false));

  const navigateTo = useCallback((targetPath, { replace = false } = {}) => {
    const clean = normalizePath(targetPath);
    const nextUrl = clean === "/" ? "/" : `/#${clean}`;
    const currentFull = `${normalizePath(window.location.pathname)}${window.location.hash || ""}`;
    if (currentFull !== nextUrl) {
      if (replace) {
        window.history.replaceState({}, "", nextUrl);
      } else {
        window.history.pushState({}, "", nextUrl);
      }
    }
    setCurrentPath(clean);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      setCurrentPath(getActiveRoute());
    };
    window.addEventListener("popstate", syncRoute);
    window.addEventListener("hashchange", syncRoute);
    return () => {
      window.removeEventListener("popstate", syncRoute);
      window.removeEventListener("hashchange", syncRoute);
    };
  }, []);

  const handleLogout = useCallback(() => {
    localStorage.removeItem("nagrikx_token");
    localStorage.removeItem("nagrikx_user");
    setCurrentUser(null);
    navigateTo("/", { replace: true });
  }, [navigateTo]);

  const handleUserUpdate = useCallback((updatedUser) => {
    setCurrentUser(updatedUser);
    localStorage.setItem("nagrikx_user", JSON.stringify(updatedUser));
  }, []);

  useEffect(() => {
    const onExpired = () => handleLogout();
    window.addEventListener("nagrikx:session-expired", onExpired);
    return () => window.removeEventListener("nagrikx:session-expired", onExpired);
  }, [handleLogout]);

  useEffect(() => {
    const token = localStorage.getItem("nagrikx_token");
    if (!token || isAuthorityInvitePage) {
      return;
    }

    let cancelled = false;
    API.get("/auth/me")
      .then((res) => {
        if (cancelled) return;
        const verifiedUser = res.data?.user;
        if (verifiedUser) {
          setCurrentUser(verifiedUser);
          localStorage.setItem("nagrikx_user", JSON.stringify(verifiedUser));
          const activePath = getActiveRoute();
          if (
            (activePath === "/citizen-login" && verifiedUser.role === "citizen") ||
            (activePath === "/admin-login" && verifiedUser.role === "admin") ||
            (activePath === "/authority-login" &&
              ["officer", "field_officer", "senior_officer", "district_authority"].includes(
                verifiedUser.role
              ))
          ) {
            navigateTo(getDashboardPathForRole(verifiedUser.role), { replace: true });
          }
        } else {
          handleLogout();
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const status = err?.response?.status;
          if (status === 401 || status === 403) {
            handleLogout();
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          setRestoringSession(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthorityInvitePage, handleLogout, navigateTo]);

  if (isAuthorityInvitePage) {
    return (
      <AcceptAuthorityInvite
        onBack={() => {
          window.location.href = "/";
        }}
      />
    );
  }

  if (restoringSession) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#F8F7FE", color: "#2B1E68" }}>
        <p style={{ fontWeight: 600 }}>Restoring your NagrikX session...</p>
      </div>
    );
  }

  const renderBlockedScreen = (heading, message) => (
    <div className="auth-page" role="alert">
      <div className="auth-container">
        <div className="auth-card" style={{ textAlign: "center" }}>
          <div className="auth-heading">
            <span className="auth-eyebrow">ACCESS RESTRICTED</span>
            <h2>{heading}</h2>
            <p>{message}</p>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            {currentUser && getDashboardPathForRole(currentUser.role) !== "/" && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => navigateTo(getDashboardPathForRole(currentUser.role))}
              >
                Go to My Dashboard
              </button>
            )}
            {currentUser ? (
              <button
                type="button"
                className="button button-outline"
                onClick={handleLogout}
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                className="button button-outline"
                onClick={() => navigateTo("/")}
              >
                Back to Home
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const openCitizenLogin = (mode = "login") => {
    setCitizenInitialMode(mode);
    navigateTo("/citizen-login");
  };

  const openAdminLogin = () => {
    navigateTo("/admin-login");
  };

  const openAuthorityLogin = () => {
    navigateTo("/authority-login");
  };

  if (currentPath === "/citizen-login") {
    if (currentUser?.role === "citizen") {
      return (
        <Dashboard
          user={currentUser}
          onBack={() => navigateTo("/")}
          onLogout={handleLogout}
          onUserUpdate={handleUserUpdate}
        />
      );
    }
    if (currentUser) {
      return renderBlockedScreen(
        "Citizen Login Only",
        "You are currently signed in with a non-citizen account. Use your assigned dashboard or sign out before signing in as a citizen."
      );
    }
    return (
      <CitizenLogin
        initialMode={citizenInitialMode}
        onBack={() => navigateTo("/")}
        onAuthSuccess={(user) => {
          setCurrentUser(user);
          navigateTo("/citizen-dashboard");
        }}
        onGoToAdminLogin={openAdminLogin}
        onGoToAuthorityLogin={openAuthorityLogin}
      />
    );
  }

  if (currentPath === "/admin-login") {
    if (currentUser?.role === "admin") {
      return (
        <AdminDashboard
          user={currentUser}
          onBack={() => navigateTo("/")}
          onLogout={handleLogout}
          onUserUpdate={handleUserUpdate}
        />
      );
    }
    if (currentUser) {
      return renderBlockedScreen(
        "Access Denied — Admin Portal Restricted",
        "Your current account is not an Administrator account. Citizen and officer accounts cannot access Admin Login."
      );
    }
    return (
      <AdminLogin
        onBack={() => navigateTo("/")}
        onAuthSuccess={(user) => {
          setCurrentUser(user);
          navigateTo("/admin-dashboard");
        }}
        onGoToCitizenLogin={() => openCitizenLogin("login")}
        onGoToAuthorityLogin={openAuthorityLogin}
      />
    );
  }

  if (currentPath === "/authority-login") {
    if (currentUser?.role === "field_officer" || currentUser?.role === "officer") {
      return (
        <FieldOfficerDashboard
          user={currentUser}
          onBack={() => navigateTo("/")}
          onLogout={handleLogout}
          onUserUpdate={handleUserUpdate}
        />
      );
    }
    if (currentUser?.role === "senior_officer") {
      return (
        <SeniorOfficerDashboard
          user={currentUser}
          onBack={() => navigateTo("/")}
          onLogout={handleLogout}
          onUserUpdate={handleUserUpdate}
        />
      );
    }
    if (currentUser?.role === "district_authority") {
      return (
        <DistrictAuthorityDashboard
          user={currentUser}
          onBack={() => navigateTo("/")}
          onLogout={handleLogout}
          onUserUpdate={handleUserUpdate}
        />
      );
    }
    if (currentUser) {
      return renderBlockedScreen(
        "Authority Login Restricted",
        "You are signed in as a Citizen or Administrator. Please open your assigned dashboard or sign out first."
      );
    }
    return (
      <Auth
        onBack={() => navigateTo("/")}
        onAuthSuccess={(user) => {
          setCurrentUser(user);
          navigateTo(getDashboardPathForRole(user.role));
        }}
        onGoToCitizenLogin={() => openCitizenLogin("login")}
        onGoToAdminLogin={openAdminLogin}
      />
    );
  }

  if (currentPath === "/citizen-dashboard") {
    if (!currentUser) {
      return (
        <CitizenLogin
          notice="Please sign in with your citizen account to access the Citizen Dashboard."
          onBack={() => navigateTo("/")}
          onAuthSuccess={(user) => {
            setCurrentUser(user);
            navigateTo("/citizen-dashboard", { replace: true });
          }}
          onGoToAdminLogin={openAdminLogin}
          onGoToAuthorityLogin={openAuthorityLogin}
        />
      );
    }
    if (currentUser.role !== "citizen") {
      return renderBlockedScreen(
        "Access Denied — Citizen Portal Restricted",
        "Administrator and authority accounts cannot open the Citizen Dashboard directly."
      );
    }
    return (
      <Dashboard
        user={currentUser}
        onBack={() => navigateTo("/")}
        onLogout={handleLogout}
        onUserUpdate={handleUserUpdate}
      />
    );
  }

  if (currentPath === "/admin-dashboard") {
    if (!currentUser) {
      return (
        <AdminLogin
          notice="Please sign in with an Administrator account to access the Admin Dashboard."
          onBack={() => navigateTo("/")}
          onAuthSuccess={(user) => {
            setCurrentUser(user);
            navigateTo("/admin-dashboard", { replace: true });
          }}
          onGoToCitizenLogin={() => openCitizenLogin("login")}
          onGoToAuthorityLogin={openAuthorityLogin}
        />
      );
    }
    if (currentUser.role !== "admin") {
      return renderBlockedScreen(
        "Access Denied — Admin Portal Restricted",
        "Citizen and officer accounts are not authorized to access the Platform Admin Dashboard."
      );
    }
    return (
      <AdminDashboard
        user={currentUser}
        onBack={() => navigateTo("/")}
        onLogout={handleLogout}
        onUserUpdate={handleUserUpdate}
      />
    );
  }

  if (currentPath === "/officer-dashboard") {
    if (!currentUser) {
      return (
        <Auth
          notice="Please sign in with your Field Officer account to open the Field Officer Console."
          onBack={() => navigateTo("/")}
          onAuthSuccess={(user) => {
            setCurrentUser(user);
            navigateTo(getDashboardPathForRole(user.role), { replace: true });
          }}
          onGoToCitizenLogin={() => openCitizenLogin("login")}
          onGoToAdminLogin={openAdminLogin}
        />
      );
    }
    if (!["officer", "field_officer"].includes(currentUser.role)) {
      return renderBlockedScreen(
        "Access Denied — Field Officer Console",
        "Only assigned Field Officer accounts can access this workspace."
      );
    }
    return (
      <FieldOfficerDashboard
        user={currentUser}
        onBack={() => navigateTo("/")}
        onLogout={handleLogout}
        onUserUpdate={handleUserUpdate}
      />
    );
  }

  if (currentPath === "/senior-dashboard") {
    if (!currentUser) {
      return (
        <Auth
          notice="Please sign in with your Senior Officer account to open the Senior Officer Portal."
          onBack={() => navigateTo("/")}
          onAuthSuccess={(user) => {
            setCurrentUser(user);
            navigateTo(getDashboardPathForRole(user.role), { replace: true });
          }}
          onGoToCitizenLogin={() => openCitizenLogin("login")}
          onGoToAdminLogin={openAdminLogin}
        />
      );
    }
    if (currentUser.role !== "senior_officer") {
      return renderBlockedScreen(
        "Access Denied — Senior Officer Portal",
        "Only Senior Officer accounts can access this workspace."
      );
    }
    return (
      <SeniorOfficerDashboard
        user={currentUser}
        onBack={() => navigateTo("/")}
        onLogout={handleLogout}
        onUserUpdate={handleUserUpdate}
      />
    );
  }

  if (currentPath === "/district-dashboard") {
    if (!currentUser) {
      return (
        <Auth
          notice="Please sign in with your District Authority account to open the District Command Center."
          onBack={() => navigateTo("/")}
          onAuthSuccess={(user) => {
            setCurrentUser(user);
            navigateTo(getDashboardPathForRole(user.role), { replace: true });
          }}
          onGoToCitizenLogin={() => openCitizenLogin("login")}
          onGoToAdminLogin={openAdminLogin}
        />
      );
    }
    if (currentUser.role !== "district_authority") {
      return renderBlockedScreen(
        "Access Denied — District Authority Portal",
        "Only District Authority accounts can access this workspace."
      );
    }
    return (
      <DistrictAuthorityDashboard
        user={currentUser}
        onBack={() => navigateTo("/")}
        onLogout={handleLogout}
        onUserUpdate={handleUserUpdate}
      />
    );
  }
  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
    setMenuOpen(false);
  };

  const handlePublicTrack = async (event) => {
    if (event) event.preventDefault();
    setTrackingError("");
    setTrackingResult(null);

    const normalized = trackingId.trim().toUpperCase();
    if (!/^NGX-[A-Z0-9]{4,16}$/.test(normalized)) {
      setTrackingError("Please enter a valid complaint ID (e.g. NGX-1A2B3C4D).");
      return;
    }

    try {
      setTrackingLoading(true);
      const res = await API.get(`/complaints/track/${encodeURIComponent(normalized)}`);
      setTrackingResult(res.data.tracking);
    } catch (err) {
      setTrackingError(
        err.response?.data?.message || "Unable to find a complaint with that tracking ID."
      );
    } finally {
      setTrackingLoading(false);
    }
  };

  return (
    <div className="app-shell">
      <nav className="navbar">
        <div className="nav-inner">
          <button className="brand" onClick={() => scrollTo("home")}>
            <span className="brand-mark">
              <Globe2 size={23} />
            </span>
            <span>Nagrik<span className="brand-highlight">X</span></span>
          </button>

          <div className={`nav-links ${menuOpen ? "nav-open" : ""}`}>
            <button onClick={() => scrollTo("home")}>Home</button>
            <button onClick={() => scrollTo("about")}>About</button>
            <button onClick={() => scrollTo("features")}>Features</button>
            <button onClick={() => scrollTo("how-it-works")}>How it works</button>
            <div className="nav-mobile-auth">
              {currentUser ? (
                <>
                  <button
                    className="button button-primary"
                    onClick={() => navigateTo(getDashboardPathForRole(currentUser.role))}
                  >
                    Dashboard <ArrowRight size={16} />
                  </button>
                  <button
                    className="button button-outline"
                    onClick={() => {
                      setMenuOpen(false);
                      handleLogout();
                    }}
                  >
                    Logout
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="button button-primary"
                    onClick={() => openCitizenLogin("login")}
                  >
                    Citizen Login <ArrowRight size={16} />
                  </button>
                  <button
                    className="button button-outline"
                    onClick={openAdminLogin}
                  >
                    Admin Login
                  </button>
                </>
              )}
            </div>
          </div>

          
          <div className="nav-actions">
            {currentUser ? (
              <>
                <button
                  className="button button-outline"
                  onClick={handleLogout}
                >
                  Logout
                </button>

                <button
                  className="button button-primary"
                  onClick={() => navigateTo(getDashboardPathForRole(currentUser.role))}
                >
                  Dashboard <ArrowRight size={16} />
                </button>
              </>
            ) : (
              <>
                <button
                  className="button button-primary"
                  onClick={() => openCitizenLogin("login")}
                >
                  Citizen Login <ArrowRight size={16} />
                </button>

                <button
                  className="button button-outline"
                  onClick={openAdminLogin}
                >
                  Admin Login
                </button>
              </>
            )}
          </div>


          <button
            className="mobile-menu"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle navigation"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>
      </nav>

      <main>
        <section className="hero section-container" id="home">
          <div className="hero-content">
            <div className="eyebrow">
              <Sparkles size={14} />
              <span>SMARTER GOVERNANCE. BETTER TOMORROW.</span>
            </div>

            <h1>
              Your Voice.
              <br />
              Our <span className="gradient-text">Action.</span>
            </h1>

            <p className="hero-description">
              A smarter way to raise concerns, connect with authorities and
              make your community better. Public grievances deserve attention
              and action.
            </p>

            <div className="hero-actions">
              <button className="button button-primary button-large" onClick={() => scrollTo("portal")}>
                Raise a Complaint <ArrowRight size={18} />
              </button>
              <button className="button button-outline button-large" onClick={() => scrollTo("track")}>
                Track Complaint <Search size={17} />
              </button>
            </div>

            <div className="hero-trust">
              <span><ShieldCheck size={17} /> Transparent process</span>
              <span><BrainCircuit size={17} /> Smart triage & tracking</span>
            </div>
          </div>

          <div className="hero-visual">
            <div className="ambient ambient-one" />
            <div className="ambient ambient-two" />

            <div className="dashboard-preview">
              <div className="preview-header">
                <div>
                  <span className="preview-kicker">CITIZEN OVERVIEW</span>
                  <h3>Grievance Dashboard</h3>
                </div>
                <div className="preview-avatar">N</div>
              </div>

              <div className="preview-welcome">
                <div>
                  <span>Welcome back!</span>
                  <h3>Let's make a difference.</h3>
                </div>
                <div className="welcome-icon"><Sparkles size={22} /></div>
              </div>

              <div className="preview-stats">
                <div className="preview-stat">
                  <span className="stat-icon purple-icon"><FileText size={17} /></span>
                  <span className="stat-label">Total complaints</span>
                  <strong>--</strong>
                  <small>Your submissions</small>
                </div>
                <div className="preview-stat">
                  <span className="stat-icon blue-icon"><Clock3 size={17} /></span>
                  <span className="stat-label">In progress</span>
                  <strong>--</strong>
                  <small>Being reviewed</small>
                </div>
              </div>

              <div className="preview-activity">
                <div className="activity-heading">
                  <strong>Complaint journey</strong>
                  <span>How it works</span>
                </div>
                <div className="activity-item">
                  <span className="activity-dot dot-purple" />
                  <div><strong>Complaint submitted</strong><small>Your concern is received</small></div>
                  <CheckCircle2 size={17} className="activity-check" />
                </div>
                <div className="activity-item">
                  <span className="activity-dot dot-blue" />
                  <div><strong>Smart classification</strong><small>AI-assisted category & department routing</small></div>
                  <Sparkles size={16} className="activity-sparkle" />
                </div>
                <div className="activity-item">
                  <span className="activity-dot dot-cyan" />
                  <div><strong>Resolution tracking</strong><small>Stay updated on progress</small></div>
                  <ArrowUpRight size={17} className="activity-arrow" />
                </div>
              </div>

              <div className="preview-footer">
                <ShieldCheck size={15} />
                Designed for transparent public service
              </div>
            </div>

            <div className="floating-chip chip-top">
              <span className="chip-icon"><BrainCircuit size={18} /></span>
              <div><strong>Smart Triage</strong><small>AI-assisted routing</small></div>
            </div>

            <div className="floating-chip chip-bottom">
              <span className="chip-icon chip-icon-blue"><TrendingUp size={18} /></span>
              <div><strong>Stay informed</strong><small>Track every update</small></div>
            </div>
          </div>
        </section>

        <section className="trust-strip">
          <div className="section-container trust-inner">
            <span>BUILT AROUND CITIZENS</span>
            <div><Users size={18} /> Citizen-first</div>
            <div><ShieldCheck size={18} /> Accountable</div>
            <div><Globe2 size={18} /> Accessible</div>
            <div><Sparkles size={18} /> Intelligent</div>
          </div>
        </section>

        <section className="section-container section-block" id="about">
          <div className="section-heading">
            <span className="section-tag">ABOUT NAGRIKX</span>
            <h2>Governance that <span className="gradient-text">listens.</span></h2>
            <p>
              NagrikX bridges the gap between citizens and public authorities
              through an intelligent, transparent and accessible grievance
              management platform.
            </p>
          </div>
          <div className="about-panel">
            <div className="about-icon"><MessageSquareText size={30} /></div>
            <div>
              <h3>Every concern deserves a response.</h3>
              <p>
                From reporting local civic issues to monitoring resolution,
                NagrikX brings the entire grievance journey into one place.
              </p>
            </div>
            <button className="text-link" onClick={() => scrollTo("features")}>
              Explore features <ArrowRight size={17} />
            </button>
          </div>
        </section>

        <section className="section-block features-section" id="features">
          <div className="section-container">
            <div className="section-heading">
              <span className="section-tag">WHAT WE OFFER</span>
              <h2>Everything you need, <span className="gradient-text">in one place.</span></h2>
              <p>Simple citizen services powered by intelligent technology.</p>
            </div>

            <div className="feature-grid">
              {features.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article className="feature-card" key={feature.title}>
                    <div className={`feature-icon ${feature.color}`}>
                      <Icon size={23} />
                    </div>
                    <h3>{feature.title}</h3>
                    <p>{feature.description}</p>
                    <span className="feature-arrow"><ArrowUpRight size={18} /></span>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="section-container section-block" id="how-it-works">
          <div className="section-heading">
            <span className="section-tag">THE PROCESS</span>
            <h2>From concern to <span className="gradient-text">resolution.</span></h2>
            <p>A clear journey that keeps citizens informed at every step.</p>
          </div>

          <div className="steps-grid">
            {steps.map((step) => (
              <div className="step-card" key={step.number}>
                <span className="step-number">{step.number}</span>
                <div className="step-line" />
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section-container section-block" id="track">
          <div className="track-panel">
            <div className="track-content">
              <span className="section-tag">COMPLAINT TRACKING</span>
              <h2>Your complaint.<br /><span className="gradient-text">Your visibility.</span></h2>
              <p>Have an existing complaint ID? Enter it to view live public status updates.</p>
              <form className="track-input" onSubmit={handlePublicTrack}>
                <Search size={19} />
                <input
                  value={trackingId}
                  onChange={(event) => setTrackingId(event.target.value)}
                  placeholder="Enter your complaint ID (e.g. NGX-1A2B3C4D)"
                  aria-label="Complaint ID"
                />
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={trackingLoading}
                >
                  {trackingLoading ? "Tracking..." : "Track"} <ArrowRight size={16} />
                </button>
              </form>
              <small className="track-note"><ShieldCheck size={14} /> Your personal contact details and private documents remain protected.</small>

              {trackingError && (
                <div className="track-error-msg" role="alert">
                  {trackingError}
                </div>
              )}

              {trackingResult && (
                <div className="track-result-card" aria-live="polite">
                  <div className="track-result-head">
                    <div>
                      <span className="track-result-id">{trackingResult.complaintId}</span>
                      <h4>{trackingResult.title}</h4>
                    </div>
                    <span className="track-status-pill">{trackingResult.status}</span>
                  </div>

                  <div className="track-result-meta">
                    <div>
                      <small>Category</small>
                      <strong>{trackingResult.category}</strong>
                    </div>
                    <div>
                      <small>Department</small>
                      <strong>{trackingResult.assignedDepartment}</strong>
                    </div>
                    <div>
                      <small>Area</small>
                      <strong>{trackingResult.locationArea}</strong>
                    </div>
                    <div>
                      <small>Last Updated</small>
                      <strong>{new Date(trackingResult.lastUpdatedAt).toLocaleString()}</strong>
                    </div>
                  </div>

                  {trackingResult.timeline?.length > 0 && (
                    <div className="track-timeline-box">
                      <strong>Progress Milestones</strong>
                      <ul>
                        {[...trackingResult.timeline].reverse().map((step, idx) => (
                          <li key={idx}>
                            <span>{step.action}</span>
                            <small>
                              {step.performedByRole?.replace(/_/g, " ")} ·{" "}
                              {new Date(step.createdAt).toLocaleDateString()}
                            </small>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <button
                    type="button"
                    className="text-link"
                    style={{ marginTop: 10 }}
                    onClick={() => {
                      setTrackingResult(null);
                      setTrackingId("");
                    }}
                  >
                    Clear result
                  </button>
                </div>
              )}
            </div>
            <div className="track-decoration">
              <div className="track-orbit orbit-one" />
              <div className="track-orbit orbit-two" />
              <div className="track-center"><MapPin size={38} /></div>
              <span className="orbit-node node-one"><FileText size={18} /></span>
              <span className="orbit-node node-two"><CheckCircle2 size={18} /></span>
              <span className="orbit-node node-three"><Clock3 size={18} /></span>
            </div>
          </div>
        </section>

        <section className="section-container section-block" id="portal">
          <div className="portal-panel">
            <div className="portal-icon"><Sparkles size={25} /></div>
            <span className="section-tag">GET STARTED</span>
            <h2>Be part of a <span className="gradient-text">better tomorrow.</span></h2>
            <p>Join NagrikX and take the first step towards making your community better.</p>
            <div className="portal-actions">
              <button
                className="button button-primary"
                onClick={() => openCitizenLogin("login")}
              >
                Citizen Login <ArrowRight size={16} />
              </button>
              <button
                className="button button-outline button-large"
                onClick={() => openCitizenLogin("register")}
              >
                Citizen Register
              </button>
              <button
                className="button button-outline button-large"
                onClick={openAdminLogin}
              >
                Admin Login <ChevronRight size={17} />
              </button>
            </div>
            <span className="portal-help">
              <CircleHelp size={15} /> Department or District Officer?{" "}
              <button
                type="button"
                onClick={openAuthorityLogin}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "#5C49E6",
                  fontWeight: 700,
                  cursor: "pointer",
                  textDecoration: "underline",
                  padding: 0,
                  font: "inherit",
                }}
              >
                Authority / Officer Login
              </button>
            </span>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="section-container footer-main">
          <div className="footer-brand">
            <button className="brand" onClick={() => scrollTo("home")}>
              <span className="brand-mark"><Globe2 size={23} /></span>
              <span>Nagrik<span className="brand-highlight">X</span></span>
            </button>
            <p>Your Voice. Our Action.</p>
            <span>Making public grievance resolution smarter, simpler and more transparent.</span>
          </div>
          <div className="footer-links">
            <strong>Explore</strong>
            <button onClick={() => scrollTo("about")}>About us</button>
            <button onClick={() => scrollTo("features")}>Features</button>
            <button onClick={() => scrollTo("how-it-works")}>How it works</button>
          </div>
          <div className="footer-links">
            <strong>Portals</strong>
            <button onClick={() => openCitizenLogin("login")}>Citizen Login</button>
            <button onClick={openAdminLogin}>Admin Login</button>
            <button onClick={openAuthorityLogin}>Authority Login</button>
            <button onClick={() => scrollTo("track")}>Track complaint</button>
          </div>
        </div>
        <div className="section-container footer-bottom">
          <span>© 2026 NagrikX. All rights reserved.</span>
          <span>Built for citizens, powered by technology.</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
