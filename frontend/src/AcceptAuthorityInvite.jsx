import { useState } from "react";

import { ShieldCheck, LockKeyhole, Eye, EyeOff, ArrowLeft } from "lucide-react";
import API from "./api/axios";
import "./AcceptAuthorityInvite.css";

function readInviteToken() {
  const fromSearch = new URLSearchParams(window.location.search).get("token");
  if (fromSearch) return fromSearch;
  const hashParts = String(window.location.hash || "").split("?");
  if (hashParts.length > 1) {
    return new URLSearchParams(hashParts[1]).get("token");
  }
  return "";
}

function AcceptAuthorityInvite({ onBack }) {
  const token = readInviteToken();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!token) {
      setError("Invalid invitation link. Please check your email.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);

      const response = await API.post(
        "/authority-registration/accept",
        {
          token,
          password
        }
      );

      setSuccess(response.data.message);
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(
        err.response?.data?.message ||
        "Unable to activate your account. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="invite-page">
      <div className="invite-card">
        <button className="invite-back" onClick={onBack}>
          <ArrowLeft size={17} /> Back to NagrikX
        </button>

        <div className="invite-icon">
          <ShieldCheck size={30} />
        </div>

        <span className="invite-label">AUTHORITY ACCOUNT ACTIVATION</span>

        <h1>Set up your account</h1>

        <p className="invite-description">
          Welcome to NagrikX. Create a secure password to activate
          your authority account.
        </p>

        {!success ? (
          <form onSubmit={handleSubmit}>
            <label htmlFor="password">Create password</label>

            <div className="invite-password">
              <LockKeyhole size={18} />

              <input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter at least 8 characters"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                maxLength={128}
                required
              />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            <label htmlFor="confirmPassword">Confirm password</label>

            <div className="invite-password">
              <LockKeyhole size={18} />

              <input
                id="confirmPassword"
                type="password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                maxLength={128}
                required
              />
            </div>

            {error && <div className="invite-error">{error}</div>}

            <button
              className="invite-submit"
              type="submit"
              disabled={loading || !token}
            >
              {loading ? "Activating account..." : "Activate Account"}
            </button>
          </form>
        ) : (
          <div className="invite-success">
            <ShieldCheck size={28} />
            <p>{success}</p>
            <button
              className="invite-submit"
              onClick={onBack}
            >
              Continue to Login
            </button>
          </div>
        )}

        <div className="invite-security">
          <LockKeyhole size={15} />
          Your account is protected by secure authentication.
        </div>
      </div>
    </div>
  );
}

export default AcceptAuthorityInvite;