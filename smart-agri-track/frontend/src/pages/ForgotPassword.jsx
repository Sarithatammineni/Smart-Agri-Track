import { useState } from "react";
import { Link } from "react-router-dom";
import { forgotPassword, apiError } from "../api";
import { useI18n } from "../context/LanguageContext";

export default function ForgotPassword() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [devToken, setDevToken] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const data = await forgotPassword({ email });
      setMessage(data.message);
      if (data.devResetToken) setDevToken(data.devResetToken);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit}>
        <h1 className="auth-title">{t("Reset password")}</h1>
        <p className="auth-sub">{t("We'll email a single-use link that expires in 30 minutes.")}</p>

        <label htmlFor="email">{t("Email")}</label>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />

        {message && <p className="notice notice-success">{message}</p>}
        {devToken && (
          <div className="notice notice-info">
            <p><strong>Development mode:</strong> SMTP is not configured, so the link is shown here instead of being emailed.</p>
            <Link to={`/reset-password?token=${devToken}`}>Open reset link</Link>
          </div>
        )}
        {error && <p className="error-text" role="alert">{error}</p>}

        <button type="submit" disabled={loading}>{loading ? t("Sending…") : t("Send reset link")}</button>
        <p className="auth-switch"><Link to="/login">{t("Back to login")}</Link></p>
      </form>
    </div>
  );
}
