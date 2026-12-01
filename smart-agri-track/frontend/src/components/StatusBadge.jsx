import { STATUS_LABELS } from "../utils/format";

const VARIANTS = {
  paid: "success",
  delivered: "success",
  confirmed: "info",
  processing: "info",
  shipped: "info",
  out_for_delivery: "info",
  pending_payment: "warning",
  pending: "warning",
  failed: "danger",
  cancelled: "danger",
  refunded: "neutral",
};

export default function StatusBadge({ status }) {
  const variant = VARIANTS[status] || "neutral";
  return <span className={`badge badge-${variant}`}>{STATUS_LABELS[status] || status}</span>;
}
