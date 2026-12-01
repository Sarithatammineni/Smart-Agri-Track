import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { apiError } from "../api";
import { useI18n } from "../context/LanguageContext";

export default function Signup() {
  const { signup } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.password.length < 8) {
      setError(t("Password must be at least 8 characters."));
      return;
    }
    setLoading(true);
    try {
      await signup(form);
      navigate("/dashboard");
    } catch (err) {
      setError(apiError(err, t("Signup failed. Please try again.")));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit}>
        <h1 className="auth-title">{t("Create account")}</h1>
        <p className="auth-sub">{t("Save analyses, check weather and order supplies.")}</p>

        <label htmlFor="name">{t("Full name")}</label>
        <input id="name" name="name" required minLength={2} value={form.name} onChange={handleChange} />

        <label htmlFor="email">{t("Email")}</label>
        <input id="email" name="email" type="email" autoComplete="email" required value={form.email} onChange={handleChange} />

        <label htmlFor="phone">{t("Phone number")} <span className="optional">{t("(optional)")}</span></label>
        <input id="phone" name="phone" type="tel" placeholder="+91 90000 00000" value={form.phone} onChange={handleChange} />
        <p className="consent-text">
          If you add a phone number you may receive SMS alerts about severe weather near a saved
          farm location. Message frequency varies; message and data rates may apply. You can turn
          alerts off for each farm in your profile.
        </p>

        <label htmlFor="password">{t("Password")}</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={form.password}
          onChange={handleChange}
        />
        <p className="field-hint">{t("At least 8 characters.")}</p>

        {error && <p className="error-text" role="alert">{error}</p>}

        <button type="submit" disabled={loading}>{loading ? t("Creating account…") : t("Sign up")}</button>

        <p className="auth-switch">
          {t("Already have an account?")} <Link to="/login">{t("Log in")}</Link>
        </p>
      </form>
    </div>
  );
}
