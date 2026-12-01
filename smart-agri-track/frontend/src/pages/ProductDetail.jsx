import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiError, getProduct, getRelatedProducts } from "../api";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { formatINR } from "../utils/format";
import { useI18n } from "../context/LanguageContext";

export default function ProductDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { addItem } = useCart();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setProduct(null);
    setQuantity(1);
    getProduct(id)
      .then((data) => {
        if (cancelled) return;
        setProduct(data);
        return getRelatedProducts(id).then((rel) => !cancelled && setRelated(rel.items));
      })
      .catch((err) => !cancelled && setError(apiError(err, t("Product not found."))))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleAdd = async () => {
    setError("");
    setMessage("");
    if (!user) {
      navigate("/login", { state: { from: `/product/${id}` } });
      return;
    }
    setAdding(true);
    try {
      await addItem(product.id, quantity);
      setMessage(`${quantity} × ${product.name} added to your cart.`);
    } catch (err) {
      setError(apiError(err, "Could not add that product."));
    } finally {
      setAdding(false);
    }
  };

  if (loading) return <div className="page"><p className="muted">{t("Loading product…")}</p></div>;
  if (error && !product) {
    return (
      <div className="page">
        <p className="error-text">{error}</p>
        <Link to="/marketplace" className="primary-btn">{t("Back to marketplace")}</Link>
      </div>
    );
  }
  if (!product) return null;

  return (
    <div className="page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/marketplace">{t("Marketplace")}</Link>
        <span aria-hidden="true">/</span>
        <span>{product.category.name}</span>
      </nav>

      <div className="product-detail">
        <div className="card product-detail-media">
          <img
            src={product.imageUrl}
            alt={product.imageCredit ? `${product.name} - ${product.imageCredit.subject}` : product.name}
            width="760"
            height="570"
          />
          {product.imageCredit && (
            <p className="photo-credit">
              Photo: {product.imageCredit.subject} - {product.imageCredit.artist} (
              <a href={product.imageCredit.source} target="_blank" rel="noreferrer noopener">
                {product.imageCredit.license}
              </a>
              ). Illustrative of this product type.
            </p>
          )}
        </div>

        <div className="card">
          <span className="badge badge-neutral">{product.category.name}</span>
          <h1>{product.name}</h1>
          <p className="muted small">SKU {product.sku} · seller: {product.sellerName || "-"}</p>
          <p className="product-price large">{formatINR(product.pricePaise)} <span className="muted">/ {product.unit}</span></p>
          <p className={product.inStock ? "stock-ok" : "stock-out"}>
            {product.inStock ? `${product.stock} ${t("in stock")}` : t("Out of stock")}
          </p>
          <p>{product.description}</p>

          {product.isSample && (
            <p className="notice notice-info">
              Sample catalogue item. No real merchant, certification or regulatory approval is claimed.
            </p>
          )}

          {product.inStock && (
            <div className="add-row">
              <label htmlFor="qty" className="inline-label">{t("Quantity")}</label>
              <input
                id="qty"
                type="number"
                min={1}
                max={Math.min(99, product.stock)}
                value={quantity}
                onChange={(e) =>
                  setQuantity(Math.max(1, Math.min(Number(e.target.value) || 1, Math.min(99, product.stock))))
                }
              />
              <button type="button" onClick={handleAdd} disabled={adding}>
                {adding ? t("Adding…") : t("Add to cart")}
              </button>
            </div>
          )}

          {message && <p className="notice notice-success">{message} <Link to="/cart">{t("View cart")}</Link></p>}
          {error && <p className="error-text" role="alert">{error}</p>}
        </div>
      </div>

      <div className="split-layout">
        <section className="card">
          <h2>{t("Specifications")}</h2>
          {Object.keys(product.specifications || {}).length === 0 ? (
            <p className="muted">{t("No specifications provided.")}</p>
          ) : (
            <dl className="detail-list">
              {Object.entries(product.specifications).map(([key, value]) => (
                <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>
              ))}
            </dl>
          )}
        </section>

        <section className="card">
          <h2>{t("Usage and safety")}</h2>
          <h3>{t("Usage")}</h3>
          <p className="muted">{product.usageInfo || "Follow the manufacturer's label."}</p>
          <h3 className="section-gap">{t("Safety")}</h3>
          <p className="muted">{product.safetyInfo || "Read the label before use."}</p>
        </section>
      </div>

      {related.length > 0 && (
        <section>
          <h2>{t("Related products")}</h2>
          <div className="product-grid">
            {related.map((item) => (
              <Link to={`/product/${item.id}`} key={item.id} className="card product-card">
                <img
                  className="product-thumb"
                  src={item.imageUrl}
                  alt={item.imageCredit ? `${item.name} - ${item.imageCredit.subject}` : item.name}
                  loading="lazy"
                />
                <h3>{item.name}</h3>
                <p className="product-price">{formatINR(item.pricePaise)} <span className="muted">/ {item.unit}</span></p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
