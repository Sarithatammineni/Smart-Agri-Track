import { useCallback, useEffect, useState } from "react";
import { apiError, getProfile, getWeather, reverseGeocode, searchLocations, updateFarm } from "../api";
import { useAuth } from "../context/AuthContext";
import { useApp } from "../context/AppContext";
import { useI18n } from "../context/LanguageContext";

const DEFAULT_LOCATION = { lat: 16.3067, lon: 80.4365, label: "Guntur, Andhra Pradesh (default)" };

export default function Weather() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { setLastWeather, showNotice } = useApp();
  const [location, setLocation] = useState(null);
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [profile, setProfile] = useState(null);

  const load = useCallback(
    async (loc) => {
      setLoading(true);
      setError("");
      try {
        const data = await getWeather(loc.lat, loc.lon, loc.label);
        setWeather(data);
        setLastWeather(data);
      } catch (err) {
        setWeather(null);
        setError(apiError(err, "Weather is unavailable right now."));
      } finally {
        setLoading(false);
      }
    },
    [setLastWeather]
  );

  useEffect(() => {
    if (!user) return;
    getProfile()
      .then((data) => {
        setProfile(data);
        const farm = data.farms.find((f) => f.latitude !== null && f.longitude !== null);
        if (farm) {
          const loc = { lat: farm.latitude, lon: farm.longitude, label: farm.name };
          setLocation(loc);
          load(loc);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const requestGps = () => {
    setError("");
    if (!navigator.geolocation) return setError("Your browser does not support location access.");
    setLoading(true);
    // The browser's own timeout does not run while a permission prompt is still open, so the page
    // can hang on "Loading…" forever if the prompt is dismissed or ignored. Guard it here too.
    const guard = setTimeout(() => {
      setLoading(false);
      setError("Location is taking too long. Allow the permission prompt or search for your town below.");
    }, 12000);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        clearTimeout(guard);
        const { latitude, longitude } = position.coords;
        let label = `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`;
        try {
          const data = await reverseGeocode(latitude, longitude);
          if (data.location?.label) label = data.location.label;
        } catch {
          /* reverse geocoding is optional */
        }
        const loc = { lat: latitude, lon: longitude, label };
        setLocation(loc);
        load(loc);
      },
      (err) => {
        clearTimeout(guard);
        setLoading(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission was denied. Search for your town below instead."
            : err.code === err.TIMEOUT
              ? "Location request timed out. Please search manually."
              : "Your location could not be determined. Please search manually."
        );
      },
      { timeout: 10000, maximumAge: 120000 }
    );
  };

  const search = async (e) => {
    e.preventDefault();
    if (query.trim().length < 2) return setError("Enter at least two characters to search.");
    setSearching(true);
    setError("");
    try {
      const data = await searchLocations(query.trim());
      setResults(data.results);
      if (data.results.length === 0) setError("No matching location found.");
    } catch (err) {
      setResults([]);
      setError(apiError(err, "Location search is unavailable."));
    } finally {
      setSearching(false);
    }
  };

  const choose = (place) => {
    const loc = { lat: place.lat, lon: place.lon, label: place.label };
    setLocation(loc);
    setResults([]);
    setQuery("");
    load(loc);
  };

  const saveToFarm = async () => {
    if (!profile?.farms?.length || !location) return;
    const farm = profile.farms[0];
    try {
      const updated = await updateFarm(farm.id, {
        ...farm,
        latitude: location.lat,
        longitude: location.lon,
        alertsEnabled: true,
      });
      setProfile((prev) => ({ ...prev, farms: prev.farms.map((f) => (f.id === updated.id ? updated : f)) }));
      showNotice(`Saved weather location to ${updated.name}. Severe-weather alerts are on for that farm.`);
    } catch (err) {
      setError(apiError(err, "Could not save the location to your farm."));
    }
  };

  return (
    <div className="page">
      <h1>{t("Weather")}</h1>
      <p className="subtitle">
        {t("Current conditions and a 5-day forecast from a live weather service (Open-Meteo, or OpenWeatherMap when a key is configured).")}
      </p>

      <section className="card">
        <div className="weather-controls">
          <button type="button" onClick={requestGps} disabled={loading}>
            {loading ? t("Loading…") : t("Use my current location")}
          </button>

          <form className="inline-search" onSubmit={search}>
            <label className="sr-only" htmlFor="place">{t("Search for a town or district")}</label>
            <input
              id="place"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search town or district, e.g. Warangal"
            />
            <button type="submit" className="secondary-btn" disabled={searching}>
              {searching ? t("Searching…") : t("Search")}
            </button>
          </form>

          {!user && (
            <button type="button" className="link-btn" onClick={() => load(DEFAULT_LOCATION)}>
              Show a sample location (Guntur)
            </button>
          )}
        </div>

        {results.length > 0 && (
          <ul className="search-results">
            {results.map((place) => (
              <li key={`${place.lat},${place.lon}`}>
                <button type="button" className="link-btn" onClick={() => choose(place)}>
                  {place.label}
                </button>
              </li>
            ))}
          </ul>
        )}

        {error && <p className="error-text" role="alert">{error}</p>}
      </section>

      {loading && !weather && <div className="card"><p className="muted">Fetching weather…</p></div>}

      {weather && (
        <>
          <section className={`card weather-card ${weather.current.isSevere ? "severe" : ""}`}>
            <div className="weather-head">
              <div>
                <p className="eyebrow">{t("Current conditions")}</p>
                <h2>{weather.current.location?.label || location?.label}</h2>
                <p className="muted small">
                  Observed {new Date(weather.current.observedAt).toLocaleString()} · fetched{" "}
                  {new Date(weather.current.fetchedAt).toLocaleString()}
                  {weather.current.cached ? " (cached)" : ""}
                </p>
              </div>
              <div className="weather-main">
                <span className="weather-temp">{Math.round(weather.current.temperatureC)}°C</span>
              </div>
            </div>

            <p className="weather-desc">{weather.current.condition?.description}</p>

            <dl className="detail-list two-col">
              <div><dt>{t("Feels like")}</dt><dd>{weather.current.feelsLikeC}°C</dd></div>
              <div><dt>{t("Humidity")}</dt><dd>{weather.current.humidityPct}%</dd></div>
              <div><dt>{t("Wind")}</dt><dd>{weather.current.windSpeedMs} m/s</dd></div>
              <div>
                <dt>{t("Rain")}</dt>
                <dd>{weather.current.rainfallLastHourMm ?? 0} mm / {weather.current.rainfallLast3hMm ?? 0} mm</dd>
              </div>
              <div>                <dt>{t("Cloud cover")}</dt><dd>{weather.current.cloudCoverPct ?? "-"}%</dd></div>
              <div>                <dt>{t("Pressure")}</dt><dd>{weather.current.pressureHpa ?? "-"} hPa</dd></div>
            </dl>

            {weather.current.isSevere && (
              <p className="alert-text">Severe conditions reported. Follow official IMD and local advisories.</p>
            )}

            {user && profile?.farms?.length > 0 && location && (
              <button type="button" className="secondary-btn" onClick={saveToFarm}>
                {t("Save to my farm")}: {profile.farms[0].name}
              </button>
            )}
          </section>

          {weather.forecast && (
            <section className="card">
              <h2>{t("5-day forecast")}</h2>
              <p className="muted small">
                Forecast values are model estimates, not observations. They change as new data arrives.
              </p>
              <div className="forecast-grid">
                {weather.forecast.daily.map((day) => (
                  <div key={day.date} className="forecast-day">
                    <div className="forecast-date">
                      {new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}
                    </div>
                    <div className="forecast-temps">
                      <strong>{Math.round(day.maxTempC)}°</strong> / {Math.round(day.minTempC)}°
                    </div>
                    <div className="muted small">{day.description}</div>
                    <div className="muted small">Rain {day.rainChancePct}% · {day.rainfallMm} mm</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <h2>{t("Farming guidance")}</h2>
            <ul className="guidance-list">
              {weather.guidance?.map((item) => (
                <li key={item.topic} className={`guidance guidance-${item.level}`}>
                  <strong>{item.topic}</strong>
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
            <p className="muted small">{weather.note}</p>
          </section>
        </>
      )}

      <section className="card">
        <h3>About severe-weather alerts</h3>
        <p className="muted">
          When a farm location is saved with alerts enabled, the backend can check for severe conditions
          on a schedule and send an email/SMS. That requires a continuously running server plus SMTP or
          Twilio credentials - otherwise nothing is sent, and no alert is simulated.
        </p>
      </section>
    </div>
  );
}
