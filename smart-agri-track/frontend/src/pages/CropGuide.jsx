import { useEffect, useState } from "react";
import { getCrops, apiError } from "../api";
import { useI18n } from "../context/LanguageContext";

export default function CropGuide() {
  const { t } = useI18n();
  const [crops, setCrops] = useState([]);
  const [disclaimer, setDisclaimer] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    getCrops()
      .then((data) => {
        setCrops(data.crops);
        setDisclaimer(data.disclaimer);
      })
      .catch((err) => setError(apiError(err, t("Could not load the crop guide."))))
      .finally(() => setLoading(false));
  }, []);

  const filtered = crops.filter((c) => {
    const q = query.toLowerCase();
    return !q || c.name.includes(q) || c.displayName.toLowerCase().includes(q);
  });

  return (
    <div className="page">
      <h1>{t("Crop guide")}</h1>
      <p className="subtitle">
        {t("General growing information for the 22 crops the recommendation model supports.")}
      </p>

      <div className="card">
        <label htmlFor="crop-search">{t("Search crops")}</label>
        <input
          id="crop-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. rice, cotton, mango"
        />
        {disclaimer && <p className="field-hint">{disclaimer}</p>}
        {error && <p className="error-text" role="alert">{error}</p>}
      </div>

      {loading && <p className="muted">{t("Loading crop guide…")}</p>}
      {!loading && filtered.length === 0 && <p className="empty-state">{t("No crop matches")} “{query}”.</p>}

      <div className="crop-grid">
        {filtered.map((crop) => (
          <article key={crop.name} className="card crop-card">
            <header>
              <h2>{crop.displayName}</h2>
              <span className="badge badge-neutral">{crop.season.split(";")[0]}</span>
            </header>
            <dl className="detail-list">
              <div><dt>{t("Temperature")}</dt><dd>{crop.ideal.temperatureC[0]}–{crop.ideal.temperatureC[1]}°C</dd></div>
              <div><dt>{t("Rainfall")}</dt><dd>{crop.ideal.rainfallMm[0]}–{crop.ideal.rainfallMm[1]} mm</dd></div>
              <div><dt>{t("Soil pH")}</dt><dd>{crop.ideal.ph[0]}–{crop.ideal.ph[1]}</dd></div>
              <div><dt>{t("Duration")}</dt><dd>{crop.durationDays}</dd></div>
            </dl>
            <p className="crop-water"><strong>{t("Water need:")}</strong> {crop.waterNeed}</p>
            <p className="muted small">{crop.notes}</p>
            <p className="field-hint">{crop.season}</p>
          </article>
        ))}
      </div>

      <section className="card transparency">
        <h2>{t("About this information")}</h2>
        <p className="muted">
          Ranges are broad, national-level figures compiled from public extension material and the
          training dataset. Varieties differ by district and season. Confirm variety and sowing window
          with your Krishi Vigyan Kendra or agriculture officer before planting.
        </p>
      </section>
    </div>
  );
}
