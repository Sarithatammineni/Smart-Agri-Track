import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getOrders, apiError } from "../api";
import { formatINR } from "../utils/format";
import StatusBadge from "../components/StatusBadge";
import { useI18n } from "../context/LanguageContext";

export default function Orders() {
  const { t } = useI18n();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = () => {
    setLoading(true);
    getOrders()
      .then((data) => setOrders(data.orders))
      .catch((err) => setError(apiError(err, t("Could not load your orders."))))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  return (
    <div className="page">
      <h1>{t("My orders")}</h1>
      <p className="subtitle">{t("Payment and fulfilment status come from the stored order record.")}</p>

      {loading && <p className="muted">{t("Loading orders…")}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}

      {!loading && orders.length === 0 && (
        <div className="card">
          <p className="empty-state">{t("No orders yet.")}</p>
          <Link to="/marketplace" className="primary-btn">{t("Browse the marketplace")}</Link>
        </div>
      )}

      {orders.length > 0 && (
        <div className="card table-wrap">
          <table className="data-table">
            <caption>{t("Your order history")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("Order")}</th>
                <th scope="col">{t("Placed")}</th>
                <th scope="col">{t("Items")}</th>
                <th scope="col">{t("Total")}</th>
                <th scope="col">{t("Fulfilment")}</th>
                <th scope="col">{t("Payment")}</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td><Link to={`/orders/${order.id}`}>{order.orderNumber}</Link></td>
                  <td>{new Date(order.createdAt).toLocaleString()}</td>
                  <td>{order.itemCount}</td>
                  <td className="mono">{formatINR(order.totalPaise)}</td>
                  <td><StatusBadge status={order.status} /></td>
                  <td><StatusBadge status={order.paymentStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
