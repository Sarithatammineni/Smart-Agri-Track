import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useApp } from "../context/AppContext";
import { getOrders, getProfile, getSoilHistory, getWeather, apiError } from "../api";
import { formatINR, formatPercent } from "../utils/format";
import StatusBadge from "../components/StatusBadge";
import { useI18n } from "../context/LanguageContext";

const TILES = [
  { to: "/soil", title: "Soil Analysis", text: "Get ranked crop recommendations" },
  { to: "/weather", title: "Weather", text: "Current conditions and forecast" },
  { to: "/crops", title: "Crop Guide", text: "Seasons, water need and notes" },
  { to: "/marketplace", title: "Marketplace", text: "Browse seeds and equipment" },
];

const TODAY = new Date().toLocaleDateString(undefined, {
  weekday: "long",
  year: "numeric",
  month: "long",
  day: "numeric",
});

export default function Dashboard() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { itemCount } = useCart();
  const { setLastWeather } = useApp();
  const [profile, setProfile] = useState(null);
  const [history, setHistory] = useState([]);
  const [orders, setOrders] = useState([]);
  const [weather, setWeather] = useState(null);
  const [weatherError, setWeatherError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([getProfile(), getSoilHistory(), getOrders()]).then(([profileRes, historyRes, ordersRes]) => {
      if (cancelled) return;
      if (profileRes.status === "fulfilled") setProfile(profileRes.value);
      if (historyRes.status === "fulfilled") setHistory(historyRes.value);
      if (ordersRes.status === "fulfilled") setOrders(ordersRes.value.orders);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const farm = profile?.farms?.find((f) => f.latitude !== null && f.longitude !== null) || profile?.farms?.[0];

  useEffect(() => {
    if (!farm || farm.latitude === null || farm.longitude === null) return;
    getWeather(farm.latitude, farm.longitude, farm.name)
      .then((data) => {
        setWeather(data);
        setWeatherError("");
        setLastWeather(data);
      })
      .catch((err) => setWeatherError(apiError(err, "Weather is unavailable right now.")));
  }, [farm, setLastWeather]);

  const activeOrders = orders.filter((o) => !["delivered", "cancelled"].includes(o.status));
  const lastAnalysis = history[0];
  const lastOrder = orders[0];
  const topCrop = lastAnalysis?.candidates?.[0];

  return (
    <div className="page dashboard">
      <div className="dashboard-header">
        <div>
          <h1>{t("Welcome back")}, {user?.name?.split(" ")[0]}</h1>
          <p className="subtitle">{t("Your farm at a glance.")}</p>
        </div>
        <span className="dashboard-date">{TODAY}</span>
      </div>

      {profile && profile.farms.length === 0 && (
        <div className="notice notice-warning">
          No farm location saved yet. Add one in <Link to="/profile">Profile</Link> to see weather on your dashboard and receive severe-weather alerts.
        </div>
      )}

      {profile && profile.addresses.length === 0 && (
        <div className="notice notice-info">
          Add a delivery address in <Link to="/profile">Profile</Link> before checkout.
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">{t("Soil analyses")}</div>
          <div className="stat-value">{loading ? "–" : history.length}</div>
          <div className="stat-sub">{t("Saved to your history")}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">{t("Active orders")}</div>
          <div className="stat-value">{loading ? "–" : activeOrders.length}</div>
          <div className="stat-sub">{orders.length} {t("Total").toLowerCase()}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">{t("Cart items")}</div>
          <div className="stat-value">{itemCount}</div>
          <div className="stat-sub">{t("Ready for checkout")}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">{t("Farm location")}</div>
          <div className="stat-value" style={{ fontSize: "1.1em" }}>
            {farm?.latitude !== null && farm?.latitude !== undefined ? t("Saved") : t("Not set")}
          </div>
          <div className="stat-sub">{farm?.name || t("Add in Profile")}</div>
        </div>
      </div>

      <div className="dashboard-columns">
        <div>
          <section className="card">
            <h2>{t("Weather snapshot")}</h2>
            {!farm && <p className="muted">{t("Add a farm location to see live conditions here.")}</p>}
            {farm && weatherError && <p className="error-text">{weatherError}</p>}
            {farm && !weather && !weatherError && <p className="muted">{t("Loading weather…")}</p>}
            {weather && (
              <>
                <div className="weather-snapshot">
                  <span className="temp">{Math.round(weather.current.temperatureC)}°C</span>
                  <div>
                    <div className="desc">{weather.current.condition?.description}</div>
                    <div className="muted">
                      {t("Feels like")} {weather.current.feelsLikeC}°C · {t("Humidity")} {weather.current.humidityPct}% ·{" "}
                      {t("Wind")} {weather.current.windSpeedMs} m/s
                    </div>
                    <div className="muted small">Observed {new Date(weather.current.observedAt).toLocaleString()}</div>
                  </div>
                </div>
                <p className="muted small">{weather.current.location?.label}</p>
              </>
            )}
            <Link to="/weather" className="secondary-btn">{t("Open weather")}</Link>
          </section>

          <section className="card">
            <h2>{t("Latest recommendation")}</h2>
            {!lastAnalysis && (
              <p className="empty-state">
                {t("No soil analysis yet.")} <Link to="/soil">{t("Run your first analysis")}</Link>.
              </p>
            )}
            {lastAnalysis && (
              <>
                <div className="crop-result-item">
                  <h3>{topCrop?.crop?.toUpperCase()}</h3>
                  <p>
                    Model confidence {formatPercent(topCrop?.confidence)} · analysed{" "}
                    {new Date(lastAnalysis.createdAt).toLocaleString()}
                  </p>
                </div>
                <p className="muted small">
                  Confidence is the model's probability for that crop label on its training dataset - not
                  a guarantee of yield.
                </p>
                <Link to="/soil" className="secondary-btn">{t("Open soil analysis")}</Link>
              </>
            )}
          </section>

          <section className="card">
            <h2>{t("Quick actions")}</h2>
            <div className="tile-grid">
              {TILES.map((tile) => (
                <Link to={tile.to} key={tile.to} className="tile card">
                  <h3>{t(tile.title)}</h3>
                  <p>{t(tile.text)}</p>
                </Link>
              ))}
            </div>
          </section>
        </div>

        <section className="card">
          <h2>{t("Recent activity")}</h2>
          {!lastOrder && <p className="empty-state">{t("No orders yet.")}</p>}
          {lastOrder && (
            <div className="activity-item">
              <div>
                <div className="activity-title">
                  Order {lastOrder.orderNumber} · {formatINR(lastOrder.totalPaise)}
                </div>
                <div className="activity-meta">
                  <StatusBadge status={lastOrder.status} /> <StatusBadge status={lastOrder.paymentStatus} />{" "}
                  {new Date(lastOrder.createdAt).toLocaleString()}
                </div>
              </div>
            </div>
          )}
          <Link to="/orders" className="secondary-btn">{t("View all orders")}</Link>
        </section>
      </div>
    </div>
  );
}
