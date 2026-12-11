
import { useState } from "react";
import { ArrowLeft, ShieldCheck, Eye, EyeOff, User, Mail, Phone, Lock } from "lucide-react";
import API from "./api/axios";
import "./Auth.css";

function Auth({ onBack, onAuthSuccess }) {
  const [isLogin, setIsLogin] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    password: ""
  });

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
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

      const endpoint = isLogin
        ? "/auth/login"
        : "/auth/register";

      const payload = isLogin
        ? {
            email: formData.email,
            password: formData.password
          }
        : formData;

      const response = await API.post(endpoint, payload);

      localStorage.setItem("nagrikx_token", response.data.token);
      localStorage.setItem(
        "nagrikx_user",
        JSON.stringify(response.data.user)
      );

      setSuccess(response.data.message);

      onAuthSuccess(response.data.user);

    } catch (err) {
      setError(
        err.response?.data?.message ||
        "Something went wrong. Please try again."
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
      password: ""
    });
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
          <h1>Nagrik<span>X</span></h1>
          <p>Your Voice. Our Action.</p>
        </div>

        <div className="auth-card">

          <div className="auth-heading">
            <span className="auth-eyebrow">
              CITIZEN PORTAL
            </span>

            <h2>
              {isLogin ? "Welcome back!" : "Create your account"}
            </h2>

            <p>
              {isLogin
                ? "Sign in to track and manage your grievances."
                : "Join NagrikX and make your voice heard."}
            </p>
          </div>

          <form onSubmit={handleSubmit}>

            {!isLogin && (
              <div className="auth-field">
                <label htmlFor="auth-name">Full Name</label>
                <div className="auth-input-wrapper">
                  <User size={18} />
                  <input
                    id="auth-name"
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
              <label htmlFor="auth-email">Email Address</label>
              <div className="auth-input-wrapper">
                <Mail size={18} />
                <input
                  id="auth-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="Enter your email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            {!isLogin && (
              <div className="auth-field">
                <label htmlFor="auth-phone">Phone Number</label>
                <div className="auth-input-wrapper">
                  <Phone size={18} />
                  <input
                    id="auth-phone"
                    type="tel"
                    name="phone"
                    autoComplete="tel"
                    placeholder="Enter your phone number"
                    value={formData.phone}
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="auth-password">Password</label>
              <div className="auth-input-wrapper">
                <Lock size={18} />
                <input
                  id="auth-password"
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
                  {showPassword
                    ? <EyeOff size={18} />
                    : <Eye size={18} />}
                </button>
              </div>

              {!isLogin && (
                <small>Use at least 8 characters.</small>
              )}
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
                  ? "Sign In"
                  : "Create Account"}
            </button>

          </form>

          <div className="auth-switch">
            {isLogin
              ? "Don't have an account?"
              : "Already have an account?"}

            <button type="button" onClick={switchMode}>
              {isLogin ? "Create Account" : "Sign In"}
            </button>
          </div>

        </div>

        <p className="auth-footer">
          Secure citizen access · NagrikX
        </p>

      </div>
    </div>
  );
}

export default Auth;
