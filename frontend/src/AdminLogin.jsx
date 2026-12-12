import { useState } from "react";
import { ArrowLeft, ShieldCheck, Eye, EyeOff, Mail, Lock } from "lucide-react";
import API from "./api/axios";
import "./Auth.css";

function AdminLogin({
  notice = "",
  onBack,
  onAuthSuccess,
  onGoToCitizenLogin,
  onGoToAuthorityLogin,
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [credentials, setCredentials] = useState({
    email: "",
    password: "",
  });

  const handleChange = (e) => {
    setCredentials((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    try {
      setLoading(true);
      const response = await API.post("/auth/login", {
        email: credentials.email,
        password: credentials.password,
        portal: "admin",
      });

      const authenticatedUser = response.data?.user;
      if (!authenticatedUser || authenticatedUser.role !== "admin") {
        localStorage.removeItem("nagrikx_token");
        localStorage.removeItem("nagrikx_user");
        setError(
          "Access denied. Only Platform Administrator accounts can sign in through Admin Login."
        );
        return;
      }

      localStorage.setItem("nagrikx_token", response.data.token);
      localStorage.setItem("nagrikx_user", JSON.stringify(authenticatedUser));
      setSuccess(response.data.message || "Administrator signed in.");
      onAuthSuccess(authenticatedUser);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to verify administrator credentials. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page admin-auth-page">
      <button className="auth-back-button" onClick={onBack}>
        <ArrowLeft size={18} />
        Back to Home
      </button>

      <div className="auth-container">
        <div className="auth-brand">
          <div className="auth-logo admin-auth-logo">
            <ShieldCheck size={30} />
          </div>
          <h1>
            Nagrik<span>X</span>
          </h1>
          <p>Platform Governance & Administration Console</p>
        </div>

        <div className="auth-card admin-auth-card">
          <div className="auth-heading">
            <span className="auth-eyebrow admin-auth-eyebrow">
              RESTRICTED ADMINISTRATION PORTAL
            </span>
            <h2>Admin Login</h2>
            <p>
              Authorized Platform Administrators only. Sign in to verify
              complaints, manage departments and official contacts, monitor SLA
              escalations, and approve reward vouchers.
            </p>
          </div>

          {notice && !error && (
            <div className="auth-message auth-info" role="status">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="auth-field">
              <label htmlFor="admin-email">Administrator Email</label>
              <div className="auth-input-wrapper">
                <Mail size={18} />
                <input
                  id="admin-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="Enter official administrator email"
                  value={credentials.email}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="admin-password">Administrator Password</label>
              <div className="auth-input-wrapper">
                <Lock size={18} />
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter administrator password"
                  value={credentials.password}
                  onChange={handleChange}
                  minLength={8}
                  required
                />

                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <small>
                Administrator accounts are provisioned strictly on the backend; public registration is disabled.
              </small>
            </div>

            {error && (
              <div className="auth-message auth-error" role="alert">
                {error}
              </div>
            )}

            {success && (
              <div className="auth-message auth-success" role="status">
                {success}
              </div>
            )}

            <button
              type="submit"
              className="auth-submit-button admin-auth-submit"
              disabled={loading}
            >
              {loading ? "Verifying Credentials..." : "Sign In to Admin Dashboard"}
            </button>
          </form>

          <div className="auth-alt-links">
            {onGoToCitizenLogin && (
              <button type="button" onClick={onGoToCitizenLogin}>
                Citizen? Go to Citizen Login
              </button>
            )}
            {onGoToAuthorityLogin && (
              <button type="button" onClick={onGoToAuthorityLogin}>
                Department Officer Login
              </button>
            )}
          </div>
        </div>

        <p className="auth-footer">
          Protected administrator gateway · NagrikX
        </p>
      </div>
    </div>
  );
}

export default AdminLogin;
