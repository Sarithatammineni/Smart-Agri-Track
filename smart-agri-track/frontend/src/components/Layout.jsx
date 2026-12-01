import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useApp } from "../context/AppContext";
import { useI18n } from "../context/LanguageContext";
import LanguageSwitcher from "./LanguageSwitcher";

const APP_LINKS = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/soil", label: "Soil Analysis" },
  { to: "/weather", label: "Weather" },
  { to: "/crops", label: "Crop Guide" },
  { to: "/market", label: "Market Prices" },
  { to: "/marketplace", label: "Marketplace" },
  { to: "/orders", label: "My Orders" },
  { to: "/profile", label: "Profile" },
];

const PUBLIC_LINKS = [
  { to: "/", label: "Home" },
  { to: "/marketplace", label: "Marketplace" },
  { to: "/crops", label: "Crop Guide" },
  { to: "/market", label: "Market Prices" },
  { to: "/weather", label: "Weather" },
];

function Sidebar() {
  const { user, logout, isAdmin } = useAuth();
  const { itemCount } = useCart();
  const { t } = useI18n();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <aside className="sidebar">
      <Link to="/dashboard" className="sidebar-brand">
        <span>Smart Agri Track</span>
      </Link>

      <nav className="sidebar-nav" aria-label={t("Main navigation")}>
        {APP_LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            aria-label={t(link.label)}
            className={({ isActive }) => "sidebar-link" + (isActive ? " active" : "")}
          >
            <span>{t(link.label)}</span>
            {link.to === "/marketplace" && itemCount > 0 && (
              <span className="nav-count" aria-label={`${itemCount} ${t("items in cart")}`}>{itemCount}</span>
            )}
          </NavLink>
        ))}
        {isAdmin && (
          <NavLink to="/admin" aria-label={t("Admin")} className={({ isActive }) => "sidebar-link" + (isActive ? " active" : "")}>
            <span>{t("Admin")}</span>
          </NavLink>
        )}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-user-row">
          <span className="sidebar-user-name">{user.name}</span>
          <span className="role-pill">{user.role}</span>
        </div>
        <LanguageSwitcher />
        <button type="button" className="sidebar-logout" onClick={handleLogout}>
          {t("Log out")}
        </button>
      </div>
    </aside>
  );
}

function PublicHeader() {
  const { itemCount } = useCart();
  const { t } = useI18n();
  return (
    <header className="topbar">
      <Link to="/" className="topbar-brand">
        Smart Agri Track
      </Link>
      <nav className="topbar-nav" aria-label={t("Main navigation")}>
        {PUBLIC_LINKS.map((link) => (
          <NavLink key={link.to} to={link.to} end={link.to === "/"}>
            {t(link.label)}
          </NavLink>
        ))}
      </nav>
      <div className="topbar-actions">
        <LanguageSwitcher compact />
        <Link to="/marketplace" className="topbar-cart" aria-label={`${t("Cart")}, ${itemCount}`}>
          <span>{t("Cart")}</span> {itemCount > 0 && <span className="nav-count">{itemCount}</span>}
        </Link>
        <Link to="/login" className="secondary-btn small-btn">{t("Log in")}</Link>
        <Link to="/signup" className="primary-btn small-btn">{t("Sign up")}</Link>
      </div>
    </header>
  );
}

function Notice() {
  const { notice, clearNotice } = useApp();
  const { t } = useI18n();
  if (!notice) return null;
  return (
    <div className={`toast toast-${notice.variant}`} role="status">
      <span>{notice.message}</span>
      <button type="button" className="toast-close" onClick={clearNotice} aria-label={t("Dismiss")}>{t("Dismiss")}</button>
    </div>
  );
}

export default function Layout({ children }) {
  const { user } = useAuth();
  return (
    <div className={user ? "app-shell" : "public-shell"}>
      {user ? <Sidebar /> : <PublicHeader />}
      <div className="main-area">
        <Notice />
        {children}
      </div>
    </div>
  );
}
