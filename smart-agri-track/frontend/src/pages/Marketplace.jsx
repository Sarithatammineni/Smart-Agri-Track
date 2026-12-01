import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiError, getCategories, getProducts } from "../api";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { formatINR } from "../utils/format";
import { useI18n } from "../context/LanguageContext";

const SORT_OPTIONS = [
  { value: "relevance", label: "Relevance" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "name_asc", label: "Name A–Z" },
  { value: "stock_desc", label: "Most in stock" },
];

export default function Marketplace() {
  const { user } = useAuth();
  const { addItem, itemCount, totalPaise } = useCart();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("relevance");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState("");
  const [added, setAdded] = useState("");

  useEffect(() => {
    getCategories()
      .then((data) => setCategories(data.categories))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      getProducts({ q: query || undefined, category: category || undefined, sort, inStock: inStockOnly || undefined })
        .then((data) => {
          if (cancelled) return;
          setProducts(data.items);
          setTotal(data.total);
          setError("");
        })
        .catch((err) => !cancelled && setError(apiError(err, t("Could not load products."))))
        .finally(() => !cancelled && setLoading(false));
    }, query ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, category, sort, inStockOnly]);

  const handleAdd = async (product) => {
    setError("");
    setAdded("");
    if (!user) {
      navigate("/login", { state: { from: `/product/${product.id}` } });
      return;
    }
    setAdding(product.id);
    try {
      await addItem(product.id, 1);
      setAdded(product.id);
      setTimeout(() => setAdded(""), 1800);
    } catch (err) {
      setError(apiError(err, t("Could not add that product to the cart.")));
    } finally {
      setAdding("");
    }
  };

  return (
    <div className="page">
      <div className="page-header-row">
        <div>
          <h1>{t("Marketplace")}</h1>
          <p className="subtitle">
            {t(
              "Sample agricultural catalogue - not live merchant inventory. Prices are in INR and stock is checked again at checkout."
            )}
          </p>
        </div>
        {user && (
          <Link to="/cart" className="cart-btn">
            {t("Cart")} ({itemCount}){itemCount > 0 ? ` · ${formatINR(totalPaise)}` : ""}
          </Link>
        )}
      </div>

      <section className="card filters">
        <div className="filters-row">
          <div className="filter-search">
            <label htmlFor="product-search">{t("Search products")}</label>
            <input
              id="product-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. urea, drip, sprayer"
            />
          </div>
          <div>
            <label htmlFor="sort">{t("Sort")}</label>
            <select id="sort" value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{t(option.label)}</option>
              ))}
            </select>
          </div>
          <label className="checkbox-row">
            <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} />
            {t("In stock only")}
          </label>
        </div>

        <div className="chip-row" role="group" aria-label={t("Filter by category")}>
          <button type="button" className={`chip ${category === "" ? "active" : ""}`} onClick={() => setCategory("")}>
            {t("All")} ({total})
          </button>
          {categories.map((c) => (
            <button
              type="button"
              key={c.id}
              className={`chip ${category === c.slug ? "active" : ""}`}
              onClick={() => setCategory(c.slug)}
            >
              {c.name} ({c.productCount})
            </button>
          ))}
        </div>
      </section>

      {error && <p className="error-text" role="alert">{error}</p>}
      {loading && <p className="muted">{t("Loading products…")}</p>}
      {!loading && products.length === 0 && (
        <p className="empty-state">{t("No products match those filters.")}</p>
      )}

      <div className="product-grid">
        {products.map((product) => (
          <article key={product.id} className="card product-card">
            <Link to={`/product/${product.id}`} className="product-media">
              <img
                className="product-thumb"
                src={product.imageUrl}
                alt={product.imageCredit ? `${product.name} - ${product.imageCredit.subject}` : product.name}
                loading="lazy"
                width="480"
                height="360"
              />
            </Link>
            <span className="badge badge-neutral">{product.category.name}</span>
            <h3><Link to={`/product/${product.id}`}>{product.name}</Link></h3>
            <p className="muted small product-desc">{product.description}</p>
            <p className="product-price">
              {formatINR(product.pricePaise)} <span className="muted">/ {product.unit}</span>
            </p>
            <p className={product.inStock ? "stock-ok" : "stock-out"}>
              {product.inStock ? `${product.stock} ${t("in stock")}` : t("Out of stock")}
            </p>
            <button
              type="button"
              onClick={() => handleAdd(product)}
              disabled={!product.inStock || adding === product.id}
            >
              {adding === product.id ? t("Adding…") : added === product.id ? t("Added") : t("Add to cart")}
            </button>
          </article>
        ))}
      </div>

      <p className="muted small">
        Photos are illustrative of each kind of input or equipment and are credited under the photo
        licence on the product page. Listings are sample data without certifications or merchant
        claims; check the physical label before use.
      </p>
    </div>
  );
}
