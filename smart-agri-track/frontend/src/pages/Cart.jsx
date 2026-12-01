import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  apiError,
  createAddress,
  createOrder,
  getAddresses,
  getPaymentCapabilities,
} from "../api";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { formatINR } from "../utils/format";
import { payForOrder } from "../utils/razorpay";
import PaymentMethodPicker from "../components/PaymentMethodPicker";
import { useI18n } from "../context/LanguageContext";
import StateSelect from "../components/StateSelect";

const BLANK_ADDRESS = {
  recipientName: "",
  phone: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  pincode: "",
  label: "Home",
  isDefault: true,
};

export default function Cart() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { items, subtotalPaise, shippingPaise, totalPaise, hasBlockingIssue, updateQuantity, removeItem, refresh } = useCart();
  const navigate = useNavigate();

  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState("");
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressForm, setAddressForm] = useState(BLANK_ADDRESS);
  const [idempotencyKey] = useState(() => {
    try {
      return crypto.randomUUID();
    } catch {
      return `cart-${Date.now()}`;
    }
  });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [placeStatus, setPlaceStatus] = useState("");
  const [rowsBusy, setRowsBusy] = useState("");

  // Checkout is two steps: review the cart, then choose how to pay.
  const [stage, setStage] = useState("review");
  const [method, setMethod] = useState("upi");
  const [upiApp, setUpiApp] = useState("any");
  const [capabilities, setCapabilities] = useState(null);
  const [capabilitiesError, setCapabilitiesError] = useState("");

  useEffect(() => {
    getAddresses()
      .then((data) => {
        setAddresses(data);
        const preferred = data.find((a) => a.isDefault) || data[0];
        if (preferred) setAddressId(preferred.id);
        setShowAddressForm(data.length === 0);
      })
      .catch(() => setShowAddressForm(true));
  }, []);

  const changeQuantity = async (productId, quantity) => {
    setError("");
    setRowsBusy(productId);
    try {
      await updateQuantity(productId, quantity);
    } catch (err) {
      setError(apiError(err, "Could not update the quantity."));
    } finally {
      setRowsBusy("");
    }
  };

  const remove = async (productId) => {
    setError("");
    setRowsBusy(productId);
    try {
      await removeItem(productId);
    } catch (err) {
      setError(apiError(err, "Could not remove that item."));
    } finally {
      setRowsBusy("");
    }
  };

  const saveAddress = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const created = await createAddress(addressForm);
      setAddresses((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
      setAddressId(created.id);
      setShowAddressForm(false);
      setAddressForm(BLANK_ADDRESS);
    } catch (err) {
      setError(apiError(err, "Could not save the address. Check the fields."));
    }
  };

  // Step 1 -> 2: validate the cart, then load the live payment options from the server.
  const goToPayment = async () => {
    setError("");
    setNotice("");
    if (!addressId) return setError("Choose or add a delivery address first.");
    if (hasBlockingIssue) return setError("Fix the stock issues in your cart before checkout.");

    setStage("payment");
    setCapabilitiesError("");
    try {
      const data = await getPaymentCapabilities();
      setCapabilities(data);
      if (!data.methods.some((m) => m.id === method)) setMethod(data.methods[0]?.id || "upi");
    } catch (err) {
      setCapabilitiesError(apiError(err, "Could not load the payment options."));
    }
  };

  const placeOrder = async () => {
    setError("");
    setNotice("");
    if (!addressId) return setError("Choose or add a delivery address first.");
    if (hasBlockingIssue) return setError("Fix the stock issues in your cart before checkout.");

    setBusy(true);
    setPlaceStatus("Creating your order…");
    let order;
    try {
      const data = await createOrder({ addressId, idempotencyKey });
      order = data.order;
      await refresh();
    } catch (err) {
      setError(apiError(err, "Checkout failed. Please review your cart."));
      setBusy(false);
      setPlaceStatus("");
      return;
    }

    setPlaceStatus(method === "upi" ? "Opening UPI payment…" : "Opening secure payment…");
    try {
      const outcome = await payForOrder({
        orderId: order.id,
        user,
        method,
        upiApp: method === "upi" ? upiApp : null,
      });
      if (outcome === "paid") {
        navigate(`/orders/${order.id}?paid=1`);
        return;
      }
      navigate(`/orders/${order.id}?payment=pending`);
      return;
    } catch (err) {
      const status = err?.response?.status;
      if (status === 503) {
        // The order exists and stock is reserved; the order page explains the missing
        // gateway configuration and offers a retry once keys are added.
        await refresh();
        setBusy(false);
        setPlaceStatus("");
        navigate(`/orders/${order.id}?payment=pending`);
        return;
      }
      setError(err.message || "Payment could not be completed.");
      setNotice("Your order is saved. You can retry payment from the order page.");
      setBusy(false);
      setPlaceStatus("");
      navigate(`/orders/${order.id}?payment=pending`);
    }
  };

  if (items.length === 0) {
    return (
      <div className="page">
        <h1>{t("Your cart")}</h1>
        <p className="empty-state">{t("Your cart is empty.")}</p>
        <Link to="/marketplace" className="primary-btn">{t("Browse products")}</Link>
      </div>
    );
  }

  return (
    <div className="page">
      <h1>{t("Your cart")}</h1>
      <p className="subtitle">{t("Prices and stock are rechecked on the server when you place the order.")}</p>

      <div className="cart-layout">
        <section className="card">
          <h2>{t("Items")}</h2>
          {items.map((item) => (
            <div key={item.productId} className="cart-item">
              <img className="cart-thumb" src={item.imageUrl} alt="" loading="lazy" />
              <div className="cart-item-main">
                <Link to={`/product/${item.productId}`}><strong>{item.name}</strong></Link>
                <div className="muted small">
                  {formatINR(item.unitPricePaise)} / {item.unit} · {item.stock} {t("in stock")}
                </div>
                {item.stockWarning && <p className="error-text small">{item.stockWarning}</p>}
              </div>
              <div className="cart-item-controls">
                <label className="sr-only" htmlFor={`qty-${item.productId}`}>{t("Quantity for")} {item.name}</label>
                <input
                  id={`qty-${item.productId}`}
                  type="number"
                  min={1}
                  max={Math.min(99, Math.max(1, item.stock))}
                  value={item.quantity}
                  disabled={rowsBusy === item.productId}
                  onChange={(e) => changeQuantity(item.productId, Number(e.target.value) || 1)}
                />
                <span className="mono cart-line-total">{formatINR(item.lineTotalPaise)}</span>
                <button
                  type="button"
                  className="delete-btn"
                  onClick={() => remove(item.productId)}
                  disabled={rowsBusy === item.productId}
                  aria-label={`Remove ${item.name}`}
                >
                  {t("Delete")}
                </button>
              </div>
            </div>
          ))}

          <dl className="totals">
            <div><dt>{t("Subtotal")}</dt><dd>{formatINR(subtotalPaise)}</dd></div>
            <div><dt>{t("Delivery")}</dt><dd>{shippingPaise === 0 ? t("Free") : formatINR(shippingPaise)}</dd></div>
            <div className="grand-total"><dt>{t("Total payable")}</dt><dd>{formatINR(totalPaise)}</dd></div>
          </dl>
        </section>

        <aside>
          <section className="card">
            <h2>{t("Delivery address")}</h2>
            {addresses.length > 0 && (
              <ul className="address-options">
                {addresses.map((address) => (
                  <li key={address.id}>
                    <label className="radio-row">
                      <input
                        type="radio"
                        name="address"
                        value={address.id}
                        checked={addressId === address.id}
                        onChange={() => setAddressId(address.id)}
                      />
                      <span>
                        <strong>{address.recipientName}</strong> <span className="badge badge-neutral">{address.label}</span>
                        <span className="block muted small">
                          {[address.line1, address.line2, address.city, address.state, address.pincode]
                            .filter(Boolean)
                            .join(", ")}
                          <br />{address.phone}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}

            <button type="button" className="secondary-btn" onClick={() => setShowAddressForm((s) => !s)}>
              {showAddressForm ? t("Cancel new address") : t("+ Add a new address")}
            </button>

            {showAddressForm && (
              <form className="address-form" onSubmit={saveAddress}>
                <label htmlFor="recipientName">{t("Recipient name")}</label>
                <input id="recipientName" required minLength={2} value={addressForm.recipientName} onChange={(e) => setAddressForm({ ...addressForm, recipientName: e.target.value })} />
                <label htmlFor="addr-phone">{t("Phone")}</label>
                <input id="addr-phone" required value={addressForm.phone} onChange={(e) => setAddressForm({ ...addressForm, phone: e.target.value })} placeholder="+91 90000 00000" />
                <label htmlFor="line1">{t("Address line 1")}</label>
                <input id="line1" required minLength={5} value={addressForm.line1} onChange={(e) => setAddressForm({ ...addressForm, line1: e.target.value })} />
                <label htmlFor="line2">{t("Address line 2")} <span className="optional">{t("(optional)")}</span></label>
                <input id="line2" value={addressForm.line2} onChange={(e) => setAddressForm({ ...addressForm, line2: e.target.value })} />
                <div className="form-grid">
                  <div>
                    <label htmlFor="city">{t("City / village")}</label>
                    <input id="city" required value={addressForm.city} onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="state">{t("State")}</label>
                    <StateSelect
                      id="state"
                      label={t("State")}
                      required
                      value={addressForm.state}
                      onChange={(value) => setAddressForm({ ...addressForm, state: value })}
                    />
                  </div>
                  <div>
                    <label htmlFor="pincode">{t("Pincode")}</label>
                    <input id="pincode" required inputMode="numeric" maxLength={6} value={addressForm.pincode} onChange={(e) => setAddressForm({ ...addressForm, pincode: e.target.value })} />
                  </div>
                </div>
                <button type="submit">{t("Save address")}</button>
              </form>
            )}
          </section>

          <section className="card">
            <h2>{t("Payment")}</h2>
            {stage === "review" ? (
              <>
                <p className="muted small">
                  {t(
                    "Next you choose UPI, card or net banking. Razorpay Checkout runs in test mode until live keys are configured, and the server verifies the payment signature and webhooks before an order is marked paid."
                  )}
                </p>
                {error && <p className="error-text" role="alert">{error}</p>}
                <button
                  type="button"
                  onClick={goToPayment}
                  disabled={busy || hasBlockingIssue || !addressId}
                >
                  {`${t("Place order")} · ${formatINR(totalPaise)}`}
                </button>
                <p className="field-hint">{t("You'll be redirected only after the server confirms the order.")}</p>
              </>
            ) : (
              <>
                {capabilities && !capabilities.configured && (
                  <p className="notice notice-warning">
                    Online payment is not configured on this server yet, so your order will be saved as
                    awaiting payment. An administrator can add Razorpay test keys ({" "}
                    <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>) to{" "}
                    <code>backend/.env</code>, or run <code>npm run payments:setup</code> in the{" "}
                    <code>backend</code> folder, then restart the API.
                  </p>
                )}
                {capabilities?.configured && (
                  <p className="context-chip">
                    Razorpay · {capabilities.mode === "live" ? t("live payments") : t("test mode")}
                  </p>
                )}
                {capabilitiesError && <p className="error-text" role="alert">{capabilitiesError}</p>}

                <PaymentMethodPicker
                  method={method}
                  upiApp={upiApp}
                  onMethodChange={setMethod}
                  onUpiAppChange={setUpiApp}
                  capabilities={capabilities}
                  disabled={busy}
                />

                {placeStatus && <p className="muted">{placeStatus}</p>}
                {notice && <p className="notice notice-warning">{notice}</p>}
                {error && <p className="error-text" role="alert">{error}</p>}

                <button type="button" onClick={placeOrder} disabled={busy || hasBlockingIssue || !addressId}>
                  {busy ? t("Please wait…") : `${t("Place order")} · ${formatINR(totalPaise)}`}
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    setStage("review");
                    setError("");
                  }}
                  disabled={busy}
                >
                  {t("Back to cart")}
                </button>
              </>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
