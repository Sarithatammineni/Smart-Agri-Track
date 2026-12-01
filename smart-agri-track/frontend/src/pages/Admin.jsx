import { useEffect, useState } from "react";
import {
  adjustAdminStock,
  advanceAdminOrder,
  apiError,
  cancelAdminOrder,
  createAdminProduct,
  deactivateAdminProduct,
  getAdminCategories,
  getAdminOrder,
  getAdminOrders,
  getAdminPayments,
  getAdminProducts,
  getAdminStats,
  updateAdminProduct,
} from "../api";
import { formatDate, formatINR } from "../utils/format";
import StatusBadge from "../components/StatusBadge";
import { useApp } from "../context/AppContext";

const BLANK_PRODUCT = {
  categoryId: "",
  name: "",
  sku: "",
  description: "",
  priceRupees: "",
  unit: "packet",
  stock: 0,
  sellerName: "",
  usageInfo: "",
  safetyInfo: "",
  isActive: true,
};

const NEXT_STATUS = {
  confirmed: "processing",
  processing: "shipped",
  shipped: "out_for_delivery",
  out_for_delivery: "delivered",
};

export default function Admin() {
  const { showNotice } = useApp();
  const [tab, setTab] = useState("products");
  const [stats, setStats] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [orderFilter, setOrderFilter] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [payments, setPayments] = useState([]);
  const [form, setForm] = useState(BLANK_PRODUCT);
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");

  const loadStats = () => getAdminStats().then(setStats).catch(() => {});
  const loadProducts = (q) => getAdminProducts(q).then((d) => setProducts(d.items)).catch(() => {});
  const loadOrders = (status) => getAdminOrders(status).then((d) => setOrders(d.orders)).catch(() => {});
  const loadPayments = () => getAdminPayments().then((d) => setPayments(d.payments)).catch(() => {});

  useEffect(() => {
    getAdminCategories().then((d) => setCategories(d.categories)).catch(() => {});
    loadStats();
    loadProducts();
    loadOrders("");
    loadPayments();
  }, []);

  const refreshAll = async () => {
    await Promise.all([loadStats(), loadProducts(search), loadOrders(orderFilter), loadPayments()]);
  };

  const saveProduct = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const payload = {
      categoryId: form.categoryId,
      name: form.name,
      sku: form.sku,
      description: form.description,
      pricePaise: Math.round(Number(form.priceRupees) * 100),
      unit: form.unit,
      stock: Number(form.stock),
      sellerName: form.sellerName || null,
      usageInfo: form.usageInfo || null,
      safetyInfo: form.safetyInfo || null,
      isActive: form.isActive,
    };
    try {
      if (editing) await updateAdminProduct(editing, payload);
      else await createAdminProduct(payload);
      showNotice(editing ? "Product updated." : "Product created.");
      setForm(BLANK_PRODUCT);
      setEditing("");
      await refreshAll();
    } catch (err) {
      setError(apiError(err, "Could not save the product."));
    } finally {
      setBusy(false);
    }
  };

  const editProduct = (product) => {
    setEditing(product.id);
    setForm({
      categoryId: product.category.id,
      name: product.name,
      sku: product.sku,
      description: product.description,
      priceRupees: (product.pricePaise / 100).toFixed(2),
      unit: product.unit,
      stock: product.stock,
      sellerName: product.sellerName || "",
      usageInfo: product.usageInfo || "",
      safetyInfo: product.safetyInfo || "",
      isActive: product.isActive,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deactivate = async (product) => {
    if (!window.confirm(`Deactivate “${product.name}”? It will disappear from the storefront.`)) return;
    setError("");
    try {
      await deactivateAdminProduct(product.id);
      showNotice("Product deactivated.");
      await refreshAll();
    } catch (err) {
      setError(apiError(err, "Could not deactivate the product."));
    }
  };

  const adjustStock = async (product) => {
    const deltaRaw = window.prompt(`Stock change for ${product.name} (e.g. 20 or -5):`);
    if (!deltaRaw) return;
    const delta = Number(deltaRaw);
    if (!Number.isInteger(delta) || delta === 0) return setError("Stock change must be a non-zero whole number.");
    const reason = window.prompt("Reason for the adjustment (recorded in inventory movements):", "Stock correction");
    if (!reason) return;
    setError("");
    try {
      await adjustAdminStock(product.id, { delta, reason });
      showNotice("Stock updated.");
      await refreshAll();
    } catch (err) {
      setError(apiError(err, "Could not adjust the stock."));
    }
  };

  const openOrder = async (id) => {
    setError("");
    try {
      setSelectedOrder(await getAdminOrder(id));
    } catch (err) {
      setError(apiError(err, "Could not load the order."));
    }
  };

  const advance = async (status) => {
    setError("");
    try {
      const updated = await advanceAdminOrder(selectedOrder.id, status);
      setSelectedOrder(updated);
      await refreshAll();
    } catch (err) {
      setError(apiError(err, "Could not update the order status."));
    }
  };

  const cancel = async () => {
    const reason = window.prompt("Cancellation reason (required):", "Out of stock");
    if (!reason) return;
    setError("");
    try {
      const data = await cancelAdminOrder(selectedOrder.id, reason);
      setSelectedOrder(data.order);
      showNotice("Order cancelled. Stock restored; paid orders are refunded through Razorpay.");
      await refreshAll();
    } catch (err) {
      setError(apiError(err, "Could not cancel the order."));
    }
  };

  return (
    <div className="page">
      <h1>Administration</h1>
      <p className="subtitle">Manage catalogue, inventory and order fulfilment. Every action is server-authorised.</p>

      {stats && (
        <div className="stat-grid">
          <div className="stat-card"><div className="stat-label">Users</div><div className="stat-value">{stats.users}</div></div>
          <div className="stat-card"><div className="stat-label">Paid revenue</div><div className="stat-value" style={{ fontSize: "1.4em" }}>{formatINR(stats.revenuePaise)}</div><div className="stat-sub">{stats.paidOrders} paid orders</div></div>
          <div className="stat-card"><div className="stat-label">Pending fulfilment</div><div className="stat-value">{stats.pendingFulfilment}</div></div>
          <div className="stat-card"><div className="stat-label">Pending payment</div><div className="stat-value">{stats.pendingPayments}</div></div>
          <div className="stat-card"><div className="stat-label">Low stock</div><div className="stat-value">{stats.lowStock}</div><div className="stat-sub">≤ 5 units</div></div>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Admin sections">
        {[
          ["products", "Products"],
          ["orders", "Orders"],
          ["payments", "Payments"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`tab ${tab === key ? "active" : ""}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="error-text" role="alert">{error}</p>}

      {tab === "products" && (
        <>
          <section className="card">
            <h2>{editing ? "Edit product" : "Add product"}</h2>
            <form onSubmit={saveProduct}>
              <div className="form-grid">
                <div>
                  <label htmlFor="p-name">Name</label>
                  <input id="p-name" required minLength={3} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="p-sku">SKU</label>
                  <input id="p-sku" required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="p-category">Category</label>
                  <select id="p-category" required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                    <option value="">Select category…</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="p-price">Price (₹)</label>
                  <input id="p-price" type="number" min={0} step="0.01" required value={form.priceRupees} onChange={(e) => setForm({ ...form, priceRupees: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="p-unit">Unit</label>
                  <input id="p-unit" required value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="p-stock">Stock</label>
                  <input id="p-stock" type="number" min={0} required value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="p-seller">Seller / manufacturer</label>
                  <input id="p-seller" value={form.sellerName} onChange={(e) => setForm({ ...form, sellerName: e.target.value })} />
                </div>
              </div>

              <label htmlFor="p-desc">Description</label>
              <textarea id="p-desc" required minLength={10} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />

              <label htmlFor="p-usage">Usage information</label>
              <textarea id="p-usage" rows={2} value={form.usageInfo} onChange={(e) => setForm({ ...form, usageInfo: e.target.value })} />

              <label htmlFor="p-safety">Safety / regulatory notice</label>
              <textarea id="p-safety" rows={2} value={form.safetyInfo} onChange={(e) => setForm({ ...form, safetyInfo: e.target.value })} />

              <label className="checkbox-row">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                Active (visible in the storefront)
              </label>

              <button type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Update product" : "Create product"}</button>
              {editing && (
                <button type="button" className="link-btn" onClick={() => { setEditing(""); setForm(BLANK_PRODUCT); }}>
                  Cancel edit
                </button>
              )}
            </form>
          </section>

          <section className="card">
            <div className="section-head">
              <h2>Products ({products.length})</h2>
              <div className="inline-search">
                <label className="sr-only" htmlFor="admin-product-search">Search products</label>
                <input id="admin-product-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or SKU" />
                <button type="button" className="secondary-btn" onClick={() => loadProducts(search)}>Search</button>
              </div>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th scope="col">Product</th><th scope="col">Category</th><th scope="col">Price</th><th scope="col">Stock</th><th scope="col">Status</th><th scope="col">Actions</th></tr>
                </thead>
                <tbody>
                  {products.map((product) => (
                    <tr key={product.id}>
                      <td>{product.name}<div className="muted small mono">{product.sku}</div></td>
                      <td>{product.category.name}</td>
                      <td className="mono">{formatINR(product.pricePaise)}</td>
                      <td className="mono">{product.stock}</td>
                      <td>{product.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-danger">Inactive</span>}</td>
                      <td className="actions-cell">
                        <button type="button" className="secondary-btn small-btn" onClick={() => editProduct(product)}>Edit</button>
                        <button type="button" className="secondary-btn small-btn" onClick={() => adjustStock(product)}>Stock ±</button>
                        {product.isActive && (
                          <button type="button" className="delete-btn" onClick={() => deactivate(product)}>Deactivate</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {tab === "orders" && (
        <section className="card">
          <div className="section-head">
            <h2>Orders</h2>
            <div>
              <label className="sr-only" htmlFor="order-filter">Filter by status</label>
              <select id="order-filter" value={orderFilter} onChange={(e) => { setOrderFilter(e.target.value); loadOrders(e.target.value); }}>
                <option value="">All statuses</option>
                {["pending_payment", "confirmed", "processing", "shipped", "out_for_delivery", "delivered", "cancelled"].map((s) => (
                  <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col">Total</th><th scope="col">Fulfilment</th><th scope="col">Payment</th><th scope="col"></th></tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td>{order.orderNumber}<div className="muted small">{formatDate(order.createdAt)}</div></td>
                    <td>{order.customer.name}<div className="muted small">{order.customer.email}</div></td>
                    <td className="mono">{formatINR(order.totalPaise)}</td>
                    <td><StatusBadge status={order.status} /></td>
                    <td><StatusBadge status={order.paymentStatus} /></td>
                    <td><button type="button" className="secondary-btn small-btn" onClick={() => openOrder(order.id)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selectedOrder && (
            <div className="admin-order-panel">
              <div className="section-head">
                <h3>Order {selectedOrder.orderNumber}</h3>
                <button type="button" className="link-btn" onClick={() => setSelectedOrder(null)}>Close</button>
              </div>
              <p><StatusBadge status={selectedOrder.status} /> <StatusBadge status={selectedOrder.paymentStatus} /></p>
              <p className="muted small">{formatDate(selectedOrder.createdAt)} · {selectedOrder.itemCount} items · {formatINR(selectedOrder.totalPaise)}</p>

              <ul className="plain-list">
                {selectedOrder.items.map((item) => (
                  <li key={item.productId}>
                    {item.name} × {item.quantity} = {formatINR(item.lineTotalPaise)}
                  </li>
                ))}
              </ul>

              {selectedOrder.address && (
                <address className="address-block">
                  {selectedOrder.address.recipientName}, {selectedOrder.address.line1},{" "}
                  {selectedOrder.address.city}, {selectedOrder.address.state} {selectedOrder.address.pincode} ·{" "}
                  {selectedOrder.address.phone}
                </address>
              )}

              {selectedOrder.payment && (
                <p className="muted small mono">
                  {selectedOrder.payment.provider} · {selectedOrder.payment.providerOrderId} ·{" "}
                  {selectedOrder.payment.providerPaymentId || "no payment id"} · signature{" "}
                  {selectedOrder.payment.signatureVerified ? "verified" : "not verified"}
                </p>
              )}

              <div className="admin-order-actions">
                {NEXT_STATUS[selectedOrder.status] && selectedOrder.paymentStatus === "paid" && (
                  <button type="button" onClick={() => advance(NEXT_STATUS[selectedOrder.status])}>
                    Mark {NEXT_STATUS[selectedOrder.status].replace(/_/g, " ")}
                  </button>
                )}
                {selectedOrder.status !== "cancelled" && selectedOrder.status !== "delivered" && (
                  <button type="button" className="danger-btn" onClick={cancel}>Cancel / refund</button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === "payments" && (
        <section className="card">
          <h2>Payment transactions</h2>
          <p className="muted small">Secrets are never displayed - only provider references and verification state.</p>
          {payments.length === 0 && <p className="empty-state">No payment attempts recorded yet.</p>}
          {payments.length > 0 && (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Provider order</th><th scope="col">Payment</th><th scope="col">Signature</th></tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>{payment.orderNumber}</td>
                      <td>{payment.customerEmail}</td>
                      <td className="mono">{formatINR(payment.amountPaise)}</td>
                      <td><StatusBadge status={payment.status} /></td>
                      <td className="mono small">{payment.providerOrderId || "-"}</td>
                      <td className="mono small">{payment.providerPaymentId || "-"}</td>
                      <td>{payment.signatureVerified ? "Verified" : "No"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
