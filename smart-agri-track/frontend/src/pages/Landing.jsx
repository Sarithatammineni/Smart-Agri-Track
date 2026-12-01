import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getProducts } from "../api";
import { formatINR } from "../utils/format";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/LanguageContext";

const FEATURES = [
  {
    title: "Soil analysis with a real model",
    text: "Enter N, P, K, pH, temperature, humidity and rainfall. A trained Random Forest classifier returns ranked crops with confidence and the inputs that influenced it.",
    to: "/soil",
  },
  {
    title: "Location-aware weather",
    text: "Use GPS on request or search your town. Current conditions and a 5-day forecast from a live weather service, with cautious irrigation guidance.",
    to: "/weather",
  },
  {
    title: "Crop guidance",
    text: "Season, duration, water need and general growing notes for the 22 crops the model supports.",
    to: "/crops",
  },
  {
    title: "Marketplace and orders",
    text: "Browse sample agricultural products, keep a server-side cart, check out with Razorpay in test mode, and track payment and fulfilment status.",
    to: "/marketplace",
  },
];

export default function Landing() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [products, setProducts] = useState([]);

  useEffect(() => {
    getProducts({ limit: 4, sort: "relevance" })
      .then((data) => setProducts(data.items.slice(0, 4)))
      .catch(() => setProducts([]));
  }, []);

  return (
    <div className="page landing">
      <section className="hero">
        <p className="eyebrow">{t("Smart farming and agricultural marketplace")}</p>
        <h1>{t("Plan the season with evidence, not guesswork.")}</h1>
        <p className="hero-sub">
          {t(
            "Smart Agri Track brings soil-based crop recommendations, live weather, general crop guidance and an agricultural marketplace into one place built for farmers."
          )}
        </p>
        <div className="hero-actions">
          <Link to={user ? "/dashboard" : "/signup"} className="primary-btn">
            {user ? t("Go to dashboard") : t("Create a free account")}
          </Link>
          <Link to="/marketplace" className="secondary-btn">{t("Browse marketplace")}</Link>
        </div>
        <p className="hero-note">
          Predictions are model estimates, not guarantees. Weather comes live from Open-Meteo
          (or OpenWeatherMap when a key is configured); product listings are clearly-labelled
          sample data.
        </p>
      </section>

      <section className="feature-grid" aria-label="Features">
        {FEATURES.map((feature) => (
          <Link to={user ? feature.to : "/login"} key={feature.title} className="card feature-card">
            <h2>{t(feature.title)}</h2>
            <p>{t(feature.text)}</p>
            <span className="feature-link">{user ? t("Open") : t("Log in to use")}</span>
          </Link>
        ))}
      </section>

      <section className="card">
        <h2>{t("How a recommendation is produced")}</h2>
        <ol className="steps">
          <li>
            <strong>You enter field values.</strong> Every field shows its unit and accepted range,
            and values are validated on the server as well as in the browser.
          </li>
          <li>
            <strong>The model scores 22 crops.</strong> A Random Forest classifier trained on a
            2,200-record public dataset returns ranked candidates with probability scores.
          </li>
          <li>
            <strong>You get context, not just a label.</strong> Confidence is labelled as model
            confidence, the strongest contributing inputs are shown, and general crop information
            sits alongside the limitations.
          </li>
        </ol>
      </section>

      {products.length > 0 && (
        <section>
          <div className="section-head">
            <h2>{t("From the marketplace")}</h2>
            <Link to="/marketplace" className="text-link">{t("See all products")}</Link>
          </div>
          <div className="product-grid">
            {products.map((product) => (
              <Link to={`/product/${product.id}`} key={product.id} className="card product-card">
                <img
                  className="product-thumb"
                  src={product.imageUrl}
                  alt={product.imageCredit ? `${product.name} - ${product.imageCredit.subject}` : product.name}
                  loading="lazy"
                />
                <span className="badge badge-neutral">{product.category.name}</span>
                <h3>{product.name}</h3>
                <p className="product-price">{formatINR(product.pricePaise)} <span className="muted">/ {product.unit}</span></p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="card transparency">
        <h2>{t("What is real in this project")}</h2>
        <ul className="plain-list">
          <li><strong>Real:</strong> authentication, the trained ML model and its evaluation, live weather from Open-Meteo/OpenWeatherMap, the live data.gov.in Agmarknet price feed, Razorpay signature verification and webhooks, SQLite schema with inventory transactions.</li>
          <li><strong>Sample:</strong> the product catalogue (no real merchants or certifications) and delivery partner details.</li>
          <li><strong>Needs configuration:</strong> payments (and, optionally, OpenWeatherMap instead of Open-Meteo) work only after keys are added to the backend environment. The app reports that state instead of faking results.</li>
        </ul>
      </section>
    </div>
  );
}
