import { useId } from "react";
import { isMobileDevice } from "../utils/razorpay";
import { useI18n } from "../context/LanguageContext";

/**
 * Chooses how the customer wants to pay. The selection only steers what Razorpay
 * Checkout opens first; nothing here is a payment result.
 */
export default function PaymentMethodPicker({
  method,
  upiApp,
  onMethodChange,
  onUpiAppChange,
  capabilities,
  disabled = false,
}) {
  const groupId = useId();
  const mobile = isMobileDevice();
  const { t } = useI18n();

  if (!capabilities) {
    return <p className="muted small">{t("Checking which payment methods are available…")}</p>;
  }

  const upiApps = capabilities.upiApps || [];

  return (
    <fieldset className="method-picker" disabled={disabled}>
      <legend>{t("How do you want to pay?")}</legend>

      <div className="method-grid">
        {capabilities.methods.map((option) => (
          <label
            key={option.id}
            className={`method-card ${method === option.id ? "selected" : ""}`}
            htmlFor={`${groupId}-${option.id}`}
          >
            <input
              id={`${groupId}-${option.id}`}
              type="radio"
              name={`${groupId}-method`}
              value={option.id}
              checked={method === option.id}
              onChange={() => onMethodChange(option.id)}
            />
            <span className="method-title">{t(option.label, option.label)}</span>
            <span className="muted small">{t(`method.desc.${option.id}`, option.description)}</span>
          </label>
        ))}
      </div>

      {method === "upi" && (
        <div className="upi-section">
          <p className="method-subhead">{t("Which UPI app will you use?")}</p>
          <div className="upi-grid" role="radiogroup" aria-label="UPI app">
            {upiApps.map((app) => (
              <label
                key={app.id}
                className={`upi-chip ${upiApp === app.id ? "selected" : ""}`}
                htmlFor={`${groupId}-upi-${app.id}`}
              >
                <input
                  id={`${groupId}-upi-${app.id}`}
                  type="radio"
                  name={`${groupId}-upi`}
                  value={app.id}
                  checked={upiApp === app.id}
                  onChange={() => onUpiAppChange(app.id)}
                />
                <span>{t(app.label, app.label)}</span>
              </label>
            ))}
          </div>
          <p className="field-hint">
            {mobile
              ? t("Checkout asks your phone which UPI apps it can open and lists them; tapping one launches that app with the amount filled in. If your pick is not installed, pick another app from the list.")
              : t("UPI apps open on a phone. On a computer, Checkout shows a QR code you scan with any UPI app.")}
          </p>
        </div>
      )}

      {method === "card" && (
        <p className="field-hint">
          {t("Card details are entered on Razorpay's secure page. This application never sees or stores your card number, CVV or PIN.")}
        </p>
      )}

      {method === "netbanking" && (
        <p className="field-hint">
          {t("You are redirected to your bank's page to authorise the payment. The order is marked paid only after the server verifies Razorpay's response.")}
        </p>
      )}
    </fieldset>
  );
}
