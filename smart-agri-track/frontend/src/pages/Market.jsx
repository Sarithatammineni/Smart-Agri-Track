import { useCallback, useEffect, useRef, useState } from "react";
import { apiError, getMarketPrices } from "../api";
import { formatDate } from "../utils/format";
import { useI18n } from "../context/LanguageContext";

// Spellings as they appear in the official feed (e.g. Keralam, Chattisgarh, NCT of Delhi).
const STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Keralam",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "NCT of Delhi",
  "Odisha",
  "Pondicherry",
  "Punjab",
  "Rajasthan",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];

function price(value) {
  return value === null || value === undefined ? "-" : `₹${value.toLocaleString("en-IN")}`;
}

export default function Market() {
  const { t } = useI18n();
  const [state, setState] = useState("");
  const [commodity, setCommodity] = useState("");
  const [applied, setApplied] = useState({ state: "", commodity: "" });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef(null);

  const load = useCallback(async (options = {}) => {
    const { refresh = false, silent = false } = options;
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const payload = await getMarketPrices({
        state: applied.state || undefined,
        commodity: applied.commodity || undefined,
        limit: 50,
        refresh: refresh ? 1 : undefined,
      });
      setData(payload);
      setError("");
    } catch (err) {
      setError(apiError(err, t("Could not load market prices.")));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [applied]);

  useEffect(() => {
    load();
  }, [load]);

  // Live feed: re-check for new arrivals every 5 minutes while the page is open.
  useEffect(() => {
    timer.current = setInterval(() => load({ refresh: true, silent: true }), 5 * 60 * 1000);
    return () => clearInterval(timer.current);
  }, [load]);

  const applyFilters = (event) => {
    event.preventDefault();
    setApplied({ state, commodity: commodity.trim() });
  };

  const records = data?.records || [];
  const isAggregate = data?.sourceKind === "public-aggregate";

  return (
    <div className="page">
      <h1>{t("Market prices")}</h1>
      <p className="subtitle">
        {t("Live daily commodity prices from Indian wholesale markets, in rupees per quintal. The source and fetch time tell you where the numbers came from.")}
      </p>

      <form className="filter-row" onSubmit={applyFilters}>
        <label className="sr-only" htmlFor="market-state">{t("State")}</label>
        <select
          id="market-state"
          value={state}
          onChange={(e) => setState(e.target.value)}
          disabled={data?.sourceKind === "public-aggregate"}
          title={
            data?.sourceKind === "public-aggregate"
              ? "State filtering needs the official Agmarknet feed (add DATAGOV_API_KEY)"
              : undefined
          }
        >
          <option value="">{t("All states")}</option>
          {STATES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <label className="sr-only" htmlFor="market-commodity">{t("Commodity")}</label>
        <input
          id="market-commodity"
          type="text"
          placeholder={t("Commodity, e.g. Onion")}
          value={commodity}
          onChange={(e) => setCommodity(e.target.value)}
          maxLength={60}
        />

        <button type="submit" className="primary-btn">{t("Search")}</button>
        <button
          type="button"
          className="secondary-btn"
          onClick={() => load({ refresh: true, silent: true })}
          disabled={refreshing}
        >
          {refreshing ? t("Refreshing…") : t("Refresh")}
        </button>
      </form>

      {loading && <p className="page-loading">{t("Loading live prices…")}</p>}
      {error && (
        <div>
          <p className="error-text" role="alert">{error}</p>
          <button type="button" className="secondary-btn" onClick={() => load()}>
            {t("Try again")}
          </button>
        </div>
      )}

      {!loading && !error && data && (
        <section className="card">
          <p className="muted">
            Source: {data.source} · Feed updated{" "}
            {formatDate(data.updatedAt, false)} · Retrieved{" "}
            {formatDate(data.fetchedAt)}
            {data.cached ? " (served from the server cache)" : ""} · Showing {records.length} of{" "}
            {data.total.toLocaleString("en-IN")} rows for today
          </p>

          {records.length === 0 ? (
            <p className="empty-state">
              No rows matched that filter in today's feed. Try a different state spelling or clear
              the commodity name.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="price-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Commodity")}</th>
                    <th scope="col">{t("Variety")}</th>
                    <th scope="col">{t("Market")}</th>
                    <th scope="col">{t("District")}</th>
                    <th scope="col">{t("State")}</th>
                    {!isAggregate && <th scope="col">{t("Min ₹/qtl")}</th>}
                    <th scope="col">{t("Modal ₹/qtl")}</th>
                    {!isAggregate && <th scope="col">{t("Max ₹/qtl")}</th>}
                    <th scope="col">{t("Markets")}</th>
                    <th scope="col">{t("Arrival date")}</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((row) => (
                    <tr key={row.id}>
                      <td>{row.commodity}</td>
                      <td>{row.variety || "-"}</td>
                      <td>{row.market || "-"}</td>
                      <td>{row.district || "-"}</td>
                      <td>{row.state || "-"}</td>
                      {!isAggregate && <td>{price(row.minPrice)}</td>}
                      <td><strong>{price(row.modalPrice)}</strong></td>
                      {!isAggregate && <td>{price(row.maxPrice)}</td>}
                      <td>{row.marketsReporting ?? "-"}</td>
                      <td>{row.arrivalDate || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data.notice && <p className="notice notice-warning">{data.notice}</p>}
          <p className="muted">
            Modal price is the day's most traded price in that market, not a guaranteed selling
            rate for your produce. Always confirm locally before a sale.
          </p>
        </section>
      )}
    </div>
  );
}
