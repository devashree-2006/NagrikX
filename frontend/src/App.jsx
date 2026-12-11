
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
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
import { useState } from "react";
import "./App.css";
import Dashboard from "./Dashboard";
import AcceptAuthorityInvite from "./AcceptAuthorityInvite";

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
    title: "AI-Powered Analysis",
    description:
      "Intelligent classification, urgency detection and automated complaint routing.",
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
    title: "AI analyses your issue",
    description: "Our intelligent system identifies the category and urgency.",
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

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [trackingId, setTrackingId] = useState("");
  const [showDashboard, setShowDashboard] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [currentUser, setCurrentUser] = useState(
  JSON.parse(localStorage.getItem("nagrikx_user") || "null")
);

const isAuthorityInvitePage =
  window.location.pathname === "/accept-authority-invite";

if (isAuthorityInvitePage) {
  return (
    <AcceptAuthorityInvite
      onBack={() => {
        window.location.href = "/";
      }}
    />
  );
}

if (showAuth) {
  return (
    <Auth
      onBack={() => setShowAuth(false)}
      onAuthSuccess={(user) => {
        setCurrentUser(user);
        setShowAuth(false);
        setShowDashboard(true);
      }}
    />
  );
}

if (showDashboard) {
  return (
    <Dashboard
      user={currentUser}
      onBack={() => setShowDashboard(false)}
    />
  );
}
  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
    setMenuOpen(false);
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
          </div>

          
          <div className="nav-actions">
            <button
              className="button button-outline"
              onClick={() => setShowAuth(true)}
            >
              Login
            </button>

            <button
              className="button button-primary"
              onClick={() => setShowAuth(true)}
            >
              Get Started <ArrowRight size={16} />
            </button>
          </div>


          <button
            className="mobile-menu"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle navigation"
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
              <span><BrainCircuit size={17} /> AI-assisted routing</span>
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
                  <div><strong>AI classification</strong><small>Identifying the right department</small></div>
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
              <div><strong>AI Powered</strong><small>Intelligent routing</small></div>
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
              <p>Have an existing complaint ID? Enter it to get started with tracking.</p>
              <div className="track-input">
                <Search size={19} />
                <input
                  value={trackingId}
                  onChange={(event) => setTrackingId(event.target.value)}
                  placeholder="Enter your complaint ID"
                  aria-label="Complaint ID"
                />
                <button
                  className="button button-primary"
                  onClick={() => alert("Complaint tracking will be connected to the backend in a later step.")}
                >
                  Track <ArrowRight size={16} />
                </button>
              </div>
              <small className="track-note"><ShieldCheck size={14} /> Your complaint details remain protected.</small>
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
                onClick={() => setShowAuth(true)}
              >
                Create an account
              </button>
              <button className="button button-outline button-large" onClick={() => setShowAuth(true)}>
                Sign in <ChevronRight size={17} />
              </button>
            </div>
            <span className="portal-help"><CircleHelp size={15} /> Need help? Citizen support coming soon.</span>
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
            <strong>Citizen services</strong>
            <button onClick={() => scrollTo("portal")}>Raise a complaint</button>
            <button onClick={() => scrollTo("track")}>Track complaint</button>
            <button onClick={() => scrollTo("portal")}>Login / Register</button>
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
