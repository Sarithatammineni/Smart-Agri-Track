import { useEffect, useState } from "react";
import {
  analyzeSoil,
  apiError,
  compareSoil,
  deleteSoilAnalysis,
  getModelInfo,
  getSoilHistory,
  reverseGeocode,
} from "../api";
import { useApp } from "../context/AppContext";
import { formatPercent } from "../utils/format";
import { useI18n } from "../context/LanguageContext";

const FIELDS = [
  { name: "N", label: "Nitrogen (N)", unit: "kg/ha", min: 0, max: 300, step: "1", hint: "Plant-available nitrogen from a soil test. Without a test, this is only an estimate." },
  { name: "P", label: "Phosphorus (P)", unit: "kg/ha", min: 0, max: 300, step: "1", hint: "Available phosphorus. A soil test report is the reliable source." },
  { name: "K", label: "Potassium (K)", unit: "kg/ha", min: 0, max: 300, step: "1", hint: "Exchangeable potassium. High values with low pH deserve expert review." },
  { name: "temperature", label: "Temperature", unit: "°C", min: -10, max: 55, step: "0.1", hint: "Average temperature for the growing period in your area." },
  { name: "humidity", label: "Relative humidity", unit: "%", min: 0, max: 100, step: "0.1", hint: "Typical daytime relative humidity for the season." },
  { name: "ph", label: "Soil pH", unit: "pH", min: 0, max: 14, step: "0.1", hint: "Below 6 is acidic, 6–7.5 near neutral, above 7.5 alkaline." },
  { name: "rainfall", label: "Rainfall", unit: "mm", min: 0, max: 1000, step: "0.1", hint: "Expected or recorded rainfall for the crop period." },
];

const BLANK = Object.fromEntries(FIELDS.map((f) => [f.name, ""]));

export default function SoilAnalysis() {
  const { setLastAnalysis } = useApp();
  const { t } = useI18n();
  const [form, setForm] = useState(BLANK);
  const [locationLabel, setLocationLabel] = useState("");
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState([]);
  const [comparison, setComparison] = useState(null);
  const [modelInfo, setModelInfo] = useState(null);
  const [compareError, setCompareError] = useState("");

  const loadHistory = () => getSoilHistory().then(setHistory).catch(() => setHistory([]));

  useEffect(() => {
    loadHistory();
    getModelInfo().then(setModelInfo).catch(() => setModelInfo(null));
  }, []);

  const update = (name) => (e) => setForm((prev) => ({ ...prev, [name]: e.target.value }));

  const useMyLocation = () => {
    setError("");
    if (!navigator.geolocation) return setError("Your browser does not support location access.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        setCoords({ latitude, longitude });
        try {
          const data = await reverseGeocode(latitude, longitude);
          setLocationLabel(data.location?.label || `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`);
        } catch {
          setLocationLabel(`${latitude.toFixed(3)}, ${longitude.toFixed(3)}`);
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission was denied. You can type a location instead; analysis does not require GPS."
            : "Could not get your location. Enter it manually instead."
        );
      },
      { timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setComparison(null);

    for (const field of FIELDS) {
      const value = Number(form[field.name]);
      if (form[field.name] === "" || Number.isNaN(value)) {
        return setError(`${field.label} is required and must be a number.`);
      }
      if (value < field.min || value > field.max) {
        return setError(`${field.label} must be between ${field.min} and ${field.max} ${field.unit}.`);
      }
    }

    setLoading(true);
    try {
      const data = await analyzeSoil({
        ...Object.fromEntries(FIELDS.map((f) => [f.name, Number(form[f.name])])),
        locationLabel: locationLabel || undefined,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
      });
      setResult(data);
      setLastAnalysis(data);
      loadHistory();
    } catch (err) {
      setError(apiError(err, "Could not get a recommendation. Check the inputs and try again."));
    } finally {
      setLoading(false);
    }
  };

  const toggleSelected = (id) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const runComparison = async () => {
    setCompareError("");
    try {
      const data = await compareSoil(selected);
      setComparison(data.analyses);
    } catch (err) {
      setCompareError(apiError(err, "Could not compare those analyses."));
    }
  };

  const removeAnalysis = async (id) => {
    if (!window.confirm("Delete this saved analysis?")) return;
    try {
      await deleteSoilAnalysis(id);
      setHistory((prev) => prev.filter((h) => h.id !== id));
      setSelected((prev) => prev.filter((x) => x !== id));
      if (result?.id === id) setResult(null);
    } catch (err) {
      setError(apiError(err, "Could not delete that analysis."));
    }
  };

  const top = result?.candidates?.[0];

  return (
    <div className="page">
      <h1>{t("Soil analysis")}</h1>
      <p className="subtitle">
        {t("Enter the seven values the model uses. It returns ranked crop candidates with confidence and the inputs that influenced the top result.")}
      </p>

      <div className="split-layout">
        <form className="card" onSubmit={handleSubmit} noValidate>
          <h2>{t("Field values")}</h2>
          <div className="form-grid">
            {FIELDS.map((field) => (
              <div key={field.name} className="form-field">
                <label htmlFor={`soil-${field.name}`}>
                  {t(field.label)} <span className="unit">({field.unit})</span>
                </label>
                <input
                  id={`soil-${field.name}`}
                  name={field.name}
                  type="number"
                  inputMode="decimal"
                  step={field.step}
                  min={field.min}
                  max={field.max}
                  required
                  value={form[field.name]}
                  onChange={update(field.name)}
                  placeholder={`${field.min}–${field.max}`}
                />
                <p className="field-hint">{t(field.hint)}</p>
              </div>
            ))}
          </div>

          <h2 className="section-gap">{t("Location (optional)")}</h2>
          <label htmlFor="locationLabel">{t("Village, district or region")}</label>
          <input
            id="locationLabel"
            value={locationLabel}
            onChange={(e) => setLocationLabel(e.target.value)}
            placeholder={t("e.g. Guntur, Andhra Pradesh")}
            maxLength={120}
          />
          <p className="field-hint">
            Used to label the saved analysis. Location is not a model input.
          </p>
          <button type="button" className="secondary-btn" onClick={useMyLocation} disabled={locating}>
            {locating ? t("Getting location…") : t("Use my current location")}
          </button>

          <div className="notice notice-info">
            NPK values are only laboratory-verified if they come from a soil test. Typed estimates are
            treated as estimates by the model.
          </div>

          {error && <p className="error-text" role="alert">{error}</p>}

          <button type="submit" disabled={loading}>
            {loading ? t("Analysing…") : t("Get recommendation")}
          </button>
        </form>

        <div>
          {result && (
            <section className="card" aria-live="polite">
              <div className="result-head">
                <div>
                  <p className="eyebrow">{t("Top recommendation")}</p>
                  <h2 className="result-crop">{top?.crop?.toUpperCase()}</h2>
                  <p className="muted">
                    {t("Model confidence")} <strong>{formatPercent(top?.confidence)}</strong> · {t("Saved to your history")}
                  </p>
                </div>
                <span className="badge badge-info">{result.model?.name}</span>
              </div>

              <div className="candidate-list">
                {result.candidates.map((candidate) => (
                  <div key={candidate.crop} className="candidate">
                    <div className="candidate-row">
                      <span><strong>#{candidate.rank}</strong> {candidate.crop}</span>
                      <span className="mono">{formatPercent(candidate.confidence)}</span>
                    </div>
                    <div className="bar" role="img" aria-label={`${formatPercent(candidate.confidence)} confidence`}>
                      <span style={{ width: `${Math.round(candidate.confidence * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {result.candidates[0]?.info && (
                <div className="crop-info">
                  <h3>{result.candidates[0].info.displayName}</h3>
                  <dl className="detail-list">
                    <div><dt>{t("Season")}</dt><dd>{result.candidates[0].info.season}</dd></div>
                    <div><dt>{t("Duration")}</dt><dd>{result.candidates[0].info.durationDays}</dd></div>
                    <div><dt>{t("Water need")}</dt><dd>{result.candidates[0].info.waterNeed}</dd></div>
                  </dl>
                  <p className="muted small">{result.candidates[0].info.notes}</p>
                </div>
              )}

              <h3 className="section-gap">{t("Inputs used")}</h3>
              <dl className="detail-list two-col">
                {FIELDS.map((field) => (
                  <div key={field.name}>
                    <dt>{t(field.label)}</dt>
                    <dd>{result.inputs[field.name]} {field.unit}</dd>
                  </div>
                ))}
              </dl>

              <h3 className="section-gap">{t("What influenced this result")}</h3>
              <p className="muted small">
                How much the predicted confidence for {top?.crop} changes when each input is set to the
                dataset median. Positive values pushed the model towards this crop.
              </p>
              <ul className="factor-list">
                {result.topFactors?.map((factor) => (
                  <li key={factor.feature}>
                    <span className="mono">{factor.feature}</span>
                    <span className={factor.impact >= 0 ? "factor-pos" : "factor-neg"}>
                      {factor.impact >= 0 ? "+" : ""}{Math.round(factor.impact * 100)} pts
                    </span>
                    <span className="muted small">
                      your value {factor.value} (dataset median {factor.datasetMedian})
                    </span>
                  </li>
                ))}
              </ul>

              <div className="notice notice-warning">
                <strong>{t("Limitations:")}</strong>
                <ul className="plain-list">
                  {result.limitations?.map((item) => <li key={item}>{item}</li>)}
                </ul>
                <p>{result.disclaimer}</p>
              </div>
            </section>
          )}

          {modelInfo && (
            <section className="card">
              <h2>{t("About the model")}</h2>
              <dl className="detail-list two-col">
                <div><dt>Algorithm</dt><dd>{modelInfo.modelName}</dd></div>
                <div><dt>Version</dt><dd className="mono">{modelInfo.modelVersion}</dd></div>
                <div><dt>Held-out accuracy</dt><dd>{formatPercent(modelInfo.metrics?.accuracy)}</dd></div>
                <div><dt>Macro F1</dt><dd>{formatPercent(modelInfo.metrics?.macro_f1)}</dd></div>
                <div><dt>Test rows</dt><dd>{modelInfo.metrics?.test_rows}</dd></div>
                <div><dt>Crops</dt><dd>{modelInfo.crops?.length}</dd></div>
              </dl>
              <p className="muted small">
                Trained on a public dataset of {modelInfo.dataset?.rows} records. Accuracy on this dataset
                does not transfer automatically to your field.
              </p>
            </section>
          )}
        </div>
      </div>

      <section className="card">
        <div className="section-head">
          <h2>{t("Saved analyses")}</h2>
          {history.length > 0 && (
            <button
              type="button"
              className="secondary-btn small-btn"
              onClick={runComparison}
              disabled={selected.length < 2}
            >
              {t("Compare selected")} ({selected.length})
            </button>
          )}
        </div>
        {history.length === 0 && <p className="empty-state">{t("No saved analyses yet.")}</p>}

        <ul className="history-list">
          {history.map((entry) => (
            <li key={entry.id} className="history-item">
              <label className="history-check">
                <input
                  type="checkbox"
                  checked={selected.includes(entry.id)}
                  onChange={() => toggleSelected(entry.id)}
                  aria-label={`Select analysis from ${new Date(entry.createdAt).toLocaleString()}`}
                />
                <span>
                  <strong>{entry.candidates?.map((c) => c.crop).slice(0, 3).join(" · ")}</strong>
                  <span className="muted small block">
                    {entry.locationLabel ? `${entry.locationLabel} · ` : ""}
                    N {entry.inputs.N} · P {entry.inputs.P} · K {entry.inputs.K} · pH {entry.inputs.ph} ·{" "}
                    {new Date(entry.createdAt).toLocaleString()}
                  </span>
                </span>
              </label>
              <button type="button" className="delete-btn" onClick={() => removeAnalysis(entry.id)} aria-label={t("Delete analysis")}>{t("Delete")}</button>
            </li>
          ))}
        </ul>

        {compareError && <p className="error-text">{compareError}</p>}

        {comparison && (
          <div className="table-wrap section-gap">
            <table className="data-table">
              <caption>{t("Comparison of selected analyses")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("Metric")}</th>
                  {comparison.map((analysis) => (
                    <th scope="col" key={analysis.id}>
                      {new Date(analysis.createdAt).toLocaleDateString()}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  [t("Top crop"), (a) => a.candidates[0]?.crop],
                  [t("Model confidence"), (a) => formatPercent(a.candidates[0]?.confidence)],
                  ["N (kg/ha)", (a) => a.inputs.N],
                  ["P (kg/ha)", (a) => a.inputs.P],
                  ["K (kg/ha)", (a) => a.inputs.K],
                  ["pH", (a) => a.inputs.ph],
                  [t("Temperature") + " (°C)", (a) => a.inputs.temperature],
                  [t("Humidity") + " (%)", (a) => a.inputs.humidity],
                  [t("Rainfall") + " (mm)", (a) => a.inputs.rainfall],
                  [t("Location"), (a) => a.locationLabel || "-"],
                ].map(([label, get]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {comparison.map((analysis) => (
                      <td key={analysis.id}>{get(analysis)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
