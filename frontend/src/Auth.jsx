import { useState } from "react";
import { ArrowLeft, ShieldCheck, Eye, EyeOff, Mail, Lock } from "lucide-react";
import API from "./api/axios";
import "./Auth.css";

const AUTHORITY_ROLES = [
  "officer",
  "field_officer",
  "senior_officer",
  "district_authority",
];

function Auth({
  notice = "",
  onBack,
  onAuthSuccess,
  onGoToCitizenLogin,
  onGoToAdminLogin,
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    try {
      setLoading(true);
      const response = await API.post("/auth/login", {
        email: formData.email,
        password: formData.password,
        portal: "authority",
      });

      const authenticatedUser = response.data?.user;
      if (!authenticatedUser || !AUTHORITY_ROLES.includes(authenticatedUser.role)) {
        localStorage.removeItem("nagrikx_token");
        localStorage.removeItem("nagrikx_user");
        setError(
          "Please use the Citizen Login or Admin Login page for this account."
        );
        return;
      }

      localStorage.setItem("nagrikx_token", response.data.token);
      localStorage.setItem("nagrikx_user", JSON.stringify(authenticatedUser));
      setSuccess(response.data.message);
      onAuthSuccess(authenticatedUser);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <button className="auth-back-button" onClick={onBack}>
        <ArrowLeft size={18} />
        Back to Home
      </button>

      <div className="auth-container">
        <div className="auth-brand">
          <div className="auth-logo">
            <ShieldCheck size={30} />
          </div>
          <h1>
            Nagrik<span>X</span>
          </h1>
          <p>Department & Authority Operations Portal</p>
        </div>

        <div className="auth-card">
          <div className="auth-heading">
            <span className="auth-eyebrow">AUTHORITY PORTAL</span>
            <h2>Authority / Officer Login</h2>
            <p>
              Sign in with your invited Field Officer, Senior Officer, or
              District Authority credentials to review and resolve assigned
              civic grievances.
            </p>
          </div>

          {notice && !error && (
            <div className="auth-message auth-info" role="status">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="auth-field">
              <label htmlFor="auth-email">Official Email Address</label>
              <div className="auth-input-wrapper">
                <Mail size={18} />
                <input
                  id="auth-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="Enter your official email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="auth-password">Password</label>
              <div className="auth-input-wrapper">
                <Lock size={18} />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={formData.password}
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
              className="auth-submit-button"
              disabled={loading}
            >
              {loading ? "Please wait..." : "Sign In as Authority"}
            </button>
          </form>

          <div className="auth-alt-links">
            {onGoToCitizenLogin && (
              <button type="button" onClick={onGoToCitizenLogin}>
                Citizen Login
              </button>
            )}
            {onGoToAdminLogin && (
              <button type="button" onClick={onGoToAdminLogin}>
                Admin Login
              </button>
            )}
          </div>
        </div>

        <p className="auth-footer">
          Invited Field, Senior & District Authorities · NagrikX
        </p>
      </div>
    </div>
  );
}

export default Auth;
