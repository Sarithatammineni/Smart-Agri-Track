import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { apiError } from "../api";
import { useI18n } from "../context/LanguageContext";

export default function Login() {
  const { login } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(form.email, form.password);
      navigate(location.state?.from || "/dashboard", { replace: true });
    } catch (err) {
      setError(apiError(err, t("Login failed. Please try again.")));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit}>
        <h1 className="auth-title">{t("Log in")}</h1>
        <p className="auth-sub">{t("Access your soil analyses, weather and orders.")}</p>

        <label htmlFor="email">{t("Email")}</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />

        <label htmlFor="password">{t("Password")}</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />

        {error && <p className="error-text" role="alert">{error}</p>}

        <button type="submit" disabled={loading}>{loading ? t("Logging in…") : t("Log in")}</button>

        <p className="auth-switch">
          <Link to="/forgot-password">{t("Forgot password?")}</Link>
        </p>
        <p className="auth-switch">
          {t("Don't have an account?")} <Link to="/signup">{t("Sign up")}</Link>
        </p>
      </form>
    </div>
  );
}
