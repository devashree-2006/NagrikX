import { useState } from "react";
import {
  ArrowLeft,
  UserRound,
  Eye,
  EyeOff,
  User,
  Mail,
  Phone,
  Lock,
} from "lucide-react";
import API from "./api/axios";
import "./Auth.css";

function CitizenLogin({
  initialMode = "login",
  notice = "",
  onBack,
  onAuthSuccess,
  onGoToAdminLogin,
  onGoToAuthorityLogin,
}) {
  const [isLogin, setIsLogin] = useState(initialMode !== "register");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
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

    if (!isLogin && formData.password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    try {
      setLoading(true);
      const endpoint = isLogin ? "/auth/login" : "/auth/register";
      const payload = isLogin
        ? {
            email: formData.email,
            password: formData.password,
            portal: "citizen",
          }
        : formData;

      const response = await API.post(endpoint, payload);
      const authenticatedUser = response.data?.user;

      if (!authenticatedUser || authenticatedUser.role !== "citizen") {
        localStorage.removeItem("nagrikx_token");
        localStorage.removeItem("nagrikx_user");
        setError(
          "This account is not a citizen account. Please sign in through Admin Login or Authority Login."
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
          "Unable to sign in right now. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const switchMode = () => {
    setIsLogin(!isLogin);
    setError("");
    setSuccess("");
    setFormData({
      name: "",
      email: "",
      phone: "",
      password: "",
    });
  };

  return (
    <div className="auth-page citizen-auth-page">
      <button className="auth-back-button" onClick={onBack}>
        <ArrowLeft size={18} />
        Back to Home
      </button>

      <div className="auth-container">
        <div className="auth-brand">
          <div className="auth-logo">
            <UserRound size={30} />
          </div>
          <h1>
            Nagrik<span>X</span>
          </h1>
          <p>Citizen Grievance & Civic Services Portal</p>
        </div>

        <div className="auth-card">
          <div className="auth-heading">
            <span className="auth-eyebrow">CITIZEN ACCESS</span>
            <h2>{isLogin ? "Citizen Login" : "Create Citizen Account"}</h2>
            <p>
              {isLogin
                ? "Sign in with your citizen account to report civic issues, contact local authorities, track 21-day SLA timelines, and earn rewards."
                : "Register a citizen account to submit and track public grievances in your area."}
            </p>
          </div>

          {notice && !error && (
            <div className="auth-message auth-info" role="status">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {!isLogin && (
              <div className="auth-field">
                <label htmlFor="citizen-name">Full Name</label>
                <div className="auth-input-wrapper">
                  <User size={18} />
                  <input
                    id="citizen-name"
                    type="text"
                    name="name"
                    autoComplete="name"
                    placeholder="Enter your full name"
                    value={formData.name}
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="citizen-email">Email Address</label>
              <div className="auth-input-wrapper">
                <Mail size={18} />
                <input
                  id="citizen-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="Enter your registered email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            {!isLogin && (
              <div className="auth-field">
                <label htmlFor="citizen-phone">Phone Number</label>
                <div className="auth-input-wrapper">
                  <Phone size={18} />
                  <input
                    id="citizen-phone"
                    type="tel"
                    name="phone"
                    autoComplete="tel"
                    placeholder="Enter your mobile number"
                    value={formData.phone}
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="citizen-password">Password</label>
              <div className="auth-input-wrapper">
                <Lock size={18} />
                <input
                  id="citizen-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete={isLogin ? "current-password" : "new-password"}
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
              {!isLogin && <small>Use at least 8 characters.</small>}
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
              {loading
                ? "Please wait..."
                : isLogin
                  ? "Sign In as Citizen"
                  : "Create Citizen Account"}
            </button>
          </form>

          <div className="auth-switch">
            {isLogin ? "New to NagrikX?" : "Already have a citizen account?"}
            <button type="button" onClick={switchMode}>
              {isLogin ? "Create Account" : "Citizen Login"}
            </button>
          </div>

          <div className="auth-alt-links">
            {onGoToAdminLogin && (
              <button type="button" onClick={onGoToAdminLogin}>
                Administrator? Go to Admin Login
              </button>
            )}
            {onGoToAuthorityLogin && (
              <button type="button" onClick={onGoToAuthorityLogin}>
                Department Officer Login
              </button>
            )}
          </div>
        </div>

        <p className="auth-footer">Citizen accounts only · NagrikX</p>
      </div>
    </div>
  );
}

export default CitizenLogin;
