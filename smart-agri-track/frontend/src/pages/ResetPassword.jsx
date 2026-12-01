import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { resetPassword, apiError } from "../api";
import { useI18n } from "../context/LanguageContext";

export default function ResetPassword() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError(t("Password must be at least 8 characters."));
    if (password !== confirm) return setError(t("Passwords do not match."));

    setLoading(true);
    try {
      await resetPassword({ token, newPassword: password });
      setDone(true);
      setTimeout(() => navigate("/login"), 1800);
    } catch (err) {
      setError(apiError(err, "Could not reset the password."));
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="auth-page">
        <div className="card auth-card">
          <h1 className="auth-title">{t("Invalid reset link")}</h1>
          <p className="muted">{t("This page needs a reset token. Request a new link.")}</p>
          <Link to="/forgot-password" className="primary-btn">{t("Request reset link")}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit}>
        <h1 className="auth-title">{t("Choose a new password")}</h1>
        {done ? (
          <p className="notice notice-success">{t("Password updated. Redirecting to login…")}</p>
        ) : (
          <>
            <label htmlFor="password">{t("New password")}</label>
            <input id="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <label htmlFor="confirm">{t("Confirm new password")}</label>
            <input id="confirm" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            {error && <p className="error-text" role="alert">{error}</p>}
            <button type="submit" disabled={loading}>{loading ? t("Updating…") : t("Update password")}</button>
          </>
        )}
      </form>
    </div>
  );
}
