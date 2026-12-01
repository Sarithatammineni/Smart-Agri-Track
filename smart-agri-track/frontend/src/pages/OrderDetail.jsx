import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiError, cancelOrder, getOrder, getPaymentCapabilities, getPaymentStatus } from "../api";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { formatDate, formatINR } from "../utils/format";
import { payForOrder } from "../utils/razorpay";
import { useI18n } from "../context/LanguageContext";
import StatusBadge from "../components/StatusBadge";
import PaymentMethodPicker from "../components/PaymentMethodPicker";

const STEPS = [
  { key: "pending_payment", label: "Placed" },
  { key: "confirmed", label: "Confirmed" },
  { key: "processing", label: "Processing" },
  { key: "shipped", label: "Shipped" },
  { key: "out_for_delivery", label: "Out for delivery" },
  { key: "delivered", label: "Delivered" },
];

export default function OrderDetail() {
  const { t } = useI18n();
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { refresh } = useCart();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [paying, setPaying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [method, setMethod] = useState("upi");
  const [upiApp, setUpiApp] = useState("any");
  const [capabilities, setCapabilities] = useState(null);

  const load = async ({ applyPreference = false } = {}) => {
    try {
      const data = await getOrder(id);
      setOrder(data);
      // Show the method chosen at checkout so a retry starts where the user left off.
      if (applyPreference) {
        if (data.payment?.requestedMethod) setMethod(data.payment.requestedMethod);
        if (data.payment?.requestedUpiApp) setUpiApp(data.payment.requestedUpiApp);
      }
      setError("");
    } catch (err) {
      setError(apiError(err, t("Order not found.")));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load({ applyPreference: true });
    refresh().catch(() => {});
    getPaymentCapabilities()
      .then(setCapabilities)
      .catch(() => setCapabilities(null));
    if (params.get("paid") === "1") setNotice("Payment verified by the server. Your order is confirmed.");
    if (params.get("payment") === "pending") setNotice("Payment is pending. You can retry below.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const pay = async () => {
    setError("");
    setNotice("");
    setPaying(true);
    try {
      const outcome = await payForOrder({
        orderId: order.id,
        user,
        method,
        upiApp: method === "upi" ? upiApp : null,
      });
      if (outcome === "paid") {
        setNotice("Payment verified. Order confirmed.");
        await load();
      } else {
        setNotice("Payment window closed before completion. No payment was taken.");
      }
    } catch (err) {
      if (err?.response?.status === 503) {
        setError(
          "Online payments are not configured on this server. Ask the administrator to add Razorpay test keys (see docs/RAZORPAY.md)."
        );
      } else {
        setError(err.message || "Payment could not be completed.");
      }
    } finally {
      setPaying(false);
    }
  };

  const refreshStatus = async () => {
    setRefreshing(true);
    try {
      const status = await getPaymentStatus(order.id);
      setOrder((prev) => ({ ...prev, ...status, payment: status.payment || prev.payment }));
      if (status.paymentStatus === "paid") setNotice("Payment confirmed by the server.");
      else setNotice("Still pending. The webhook may take a few seconds after payment.");
    } catch (err) {
      setError(apiError(err, "Could not refresh the payment status."));
    } finally {
      setRefreshing(false);
    }
  };

  const cancel = async () => {
    const reason = window.prompt("Why are you cancelling this order? (shown to the administrator)");
    if (reason === null) return;
    setError("");
    try {
      const data = await cancelOrder(order.id, reason || "Cancelled by customer");
      setOrder(data.order);
      setNotice("Order cancelled and reserved stock released.");
      refresh().catch(() => {});
    } catch (err) {
      setError(apiError(err, "Could not cancel this order."));
    }
  };

  if (loading) return <div className="page"><p className="muted">{t("Loading…")}</p></div>;
  if (error && !order) {
    return (
      <div className="page">
        <p className="error-text">{error}</p>
        <Link to="/orders" className="primary-btn">{t("All orders")}</Link>
      </div>
    );
  }
  if (!order) return null;

  const currentIndex = STEPS.findIndex((s) => s.key === order.status);
  const cancelled = order.status === "cancelled";

  return (
    <div className="page">
      <div className="page-header-row">
        <div>
          <h1>{t("Order")} {order.orderNumber}</h1>
          <p className="subtitle">{t("Placed")} {formatDate(order.createdAt)}</p>
        </div>
        <Link to="/orders" className="secondary-btn small-btn">{t("All orders")}</Link>
      </div>

      {notice && <p className="notice notice-success">{notice}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}

      <section className="card">
        <div className="status-badges">
          <StatusBadge status={order.status} />
          <StatusBadge status={order.paymentStatus} />
        </div>

        {cancelled ? (
          <p className="notice notice-warning">
            This order was cancelled. {order.cancellationReason ? `Reason: ${order.cancellationReason}` : ""}
            {order.paymentStatus === "refunded" ? " The payment has been refunded." : ""}
          </p>
        ) : (
          <ol className="status-tracker">
            {STEPS.map((step, index) => (
              <li key={step.key} className={`status-step ${index <= currentIndex ? "done" : ""}`}>
                <span className="status-dot" aria-hidden="true" />
                <span>{step.label}</span>
              </li>
            ))}
          </ol>
        )}

        {order.deliveryAgent && (
          <div className="delivery-agent">
            <strong>Delivery contact</strong>
            <p className="muted small">
              {order.deliveryAgent.name} · <a href={`tel:${order.deliveryAgent.phone}`}>{order.deliveryAgent.phone}</a>
            </p>
            <p className="field-hint">Delivery partner details are simulated sample data in this project.</p>
          </div>
        )}
      </section>

      <div className="split-layout">
        <section className="card">
          <h2>{t("Items")}</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th scope="col">Product</th><th scope="col">Qty</th><th scope="col">Unit price</th><th scope="col">Total</th></tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.productId}>
                    <td>{item.name}</td>
                    <td>{item.quantity}</td>
                    <td className="mono">{formatINR(item.unitPricePaise)}</td>
                    <td className="mono">{formatINR(item.lineTotalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="totals">
            <div><dt>{t("Subtotal")}</dt><dd>{formatINR(order.subtotalPaise)}</dd></div>
            <div><dt>{t("Delivery")}</dt><dd>{order.shippingPaise === 0 ? t("Free") : formatINR(order.shippingPaise)}</dd></div>
            <div className="grand-total"><dt>{t("Total")}</dt><dd>{formatINR(order.totalPaise)}</dd></div>
          </dl>
        </section>

        <div>
          <section className="card">
            <h2>{t("Payment")}</h2>
            <p>
              Status: <StatusBadge status={order.paymentStatus} />
            </p>
            {order.payment && (
              <dl className="detail-list">
                <div><dt>Razorpay order</dt><dd className="mono small">{order.payment.providerOrderId || "-"}</dd></div>
                <div><dt>Payment id</dt><dd className="mono small">{order.payment.providerPaymentId || "-"}</dd></div>
                <div><dt>Signature verified</dt><dd>{order.payment.signatureVerified ? "Yes (server-side)" : "Not yet"}</dd></div>
              </dl>
            )}

            {order.paymentStatus === "pending" && !cancelled && (
              <>
                {order.payment?.requestedMethod && (
                  <p className="muted small">
                    {t("Last chosen at checkout")}: {order.payment.requestedMethod.toUpperCase()}
                    {order.payment.requestedUpiApp && order.payment.requestedUpiApp !== "any"
                      ? ` · ${order.payment.requestedUpiApp.replace(/_/g, " ")}`
                      : ""}
                  </p>
                )}
                {capabilities && !capabilities.configured && (
                  <p className="notice notice-warning">
                    Online payment is not configured on this server yet. Add Razorpay test keys to{" "}
                    <code>backend/.env</code> (or run <code>npm run payments:setup</code> in the{" "}
                    <code>backend</code> folder) and restart the API to pay here.
                  </p>
                )}
                <PaymentMethodPicker
                  method={method}
                  upiApp={upiApp}
                  onMethodChange={setMethod}
                  onUpiAppChange={setUpiApp}
                  capabilities={capabilities}
                  disabled={paying}
                />
                <button type="button" onClick={pay} disabled={paying}>
                  {paying ? t("Please wait…") : t("Pay now")}
                </button>
                <button type="button" className="secondary-btn" onClick={refreshStatus} disabled={refreshing}>
                  {refreshing ? t("Checking…") : t("Refresh payment status")}
                </button>
                <p className="field-hint">
                  {t("Only the server's signature verification or a verified webhook marks an order paid.")}
                </p>
              </>
            )}

            {order.paymentStatus === "paid" && (
              <p className="notice notice-success">
                Payment verified. Amount {formatINR(order.payment?.amountPaise ?? order.totalPaise)}.
              </p>
            )}
          </section>

          <section className="card">
            <h2>{t("Delivery address")}</h2>
            {order.address && (
              <address className="address-block">
                <strong>{order.address.recipientName}</strong><br />
                {order.address.line1}{order.address.line2 ? `, ${order.address.line2}` : ""}<br />
                {order.address.city}, {order.address.state} {order.address.pincode}<br />
                {order.address.phone}
              </address>
            )}

            {order.cancellable && (
              <button type="button" className="danger-btn" onClick={cancel}>
                {t("Cancel this order")}
              </button>
            )}
            {order.status === "delivered" && <p className="muted small">Delivered orders cannot be cancelled.</p>}
            {order.paymentStatus === "paid" && order.status !== "delivered" && (
              <p className="muted small">Paid orders need an administrator to process a refund.</p>
            )}
          </section>
        </div>
      </div>

      <button type="button" className="link-btn" onClick={() => navigate("/marketplace")}>
        {t("Continue shopping")}
      </button>
    </div>
  );
}
