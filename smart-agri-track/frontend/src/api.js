import axios from "axios";

const api = axios.create({ baseURL: "/api", timeout: 20000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Normalise API errors into a readable message for the UI.
export function apiError(err, fallback = "Something went wrong. Please try again.") {
  return err?.response?.data?.error || (err?.code === "ECONNABORTED" ? "The request timed out." : fallback);
}

// ---------- Auth ----------
export const signup = (data) => api.post("/auth/signup", data).then((r) => r.data);
export const login = (data) => api.post("/auth/login", data).then((r) => r.data);
export const getMe = () => api.get("/auth/me").then((r) => r.data);
export const updateMe = (data) => api.patch("/auth/me", data).then((r) => r.data);
export const changePassword = (data) => api.post("/auth/change-password", data).then((r) => r.data);
export const forgotPassword = (data) => api.post("/auth/forgot-password", data).then((r) => r.data);
export const resetPassword = (data) => api.post("/auth/reset-password", data).then((r) => r.data);

// ---------- Profile, farms, addresses ----------
export const getProfile = () => api.get("/profile").then((r) => r.data);
export const getFarms = () => api.get("/farms").then((r) => r.data);
export const createFarm = (data) => api.post("/farms", data).then((r) => r.data);
export const updateFarm = (id, data) => api.patch(`/farms/${id}`, data).then((r) => r.data);
export const deleteFarm = (id) => api.delete(`/farms/${id}`).then((r) => r.data);
export const getAddresses = () => api.get("/addresses").then((r) => r.data);
export const createAddress = (data) => api.post("/addresses", data).then((r) => r.data);
export const updateAddress = (id, data) => api.patch(`/addresses/${id}`, data).then((r) => r.data);
export const deleteAddress = (id) => api.delete(`/addresses/${id}`).then((r) => r.data);

// ---------- Soil analysis ----------
export const analyzeSoil = (data) => api.post("/soil/analyze", data).then((r) => r.data);
export const getSoilHistory = () => api.get("/soil/history").then((r) => r.data);
export const getSoilAnalysis = (id) => api.get(`/soil/${id}`).then((r) => r.data);
export const deleteSoilAnalysis = (id) => api.delete(`/soil/${id}`).then((r) => r.data);
export const compareSoil = (ids) => api.post("/soil/compare", { ids }).then((r) => r.data);
export const getModelInfo = () => api.get("/soil/model-info").then((r) => r.data);

// ---------- Weather ----------
export const getWeather = (lat, lon, label) =>
  api.get("/weather", { params: label ? { lat, lon, label } : { lat, lon } }).then((r) => r.data);
export const searchLocations = (q) => api.get("/weather/search", { params: { q } }).then((r) => r.data);
export const reverseGeocode = (lat, lon) =>
  api.get("/weather/reverse", { params: { lat, lon } }).then((r) => r.data);

// ---------- Crops & market ----------
export const getCrops = () => api.get("/crops").then((r) => r.data);
export const getCrop = (name) => api.get(`/crops/${encodeURIComponent(name)}`).then((r) => r.data);
export const getMarketPrices = (params = {}) => api.get("/market", { params }).then((r) => r.data);

// ---------- Products ----------
export const getProducts = (params = {}) => api.get("/products", { params }).then((r) => r.data);
export const getCategories = () => api.get("/products/categories").then((r) => r.data);
export const getProduct = (id) => api.get(`/products/${id}`).then((r) => r.data);
export const getRelatedProducts = (id) => api.get(`/products/${id}/related`).then((r) => r.data);

// ---------- Cart ----------
export const getCart = () => api.get("/cart").then((r) => r.data);
export const addCartItem = (productId, quantity = 1) =>
  api.post("/cart/items", { productId, quantity }).then((r) => r.data);
export const updateCartItem = (productId, quantity) =>
  api.patch(`/cart/items/${productId}`, { quantity }).then((r) => r.data);
export const removeCartItem = (productId) =>
  api.delete(`/cart/items/${productId}`).then((r) => r.data);
export const clearCart = () => api.delete("/cart").then((r) => r.data);

// ---------- Orders ----------
export const createOrder = (data) => api.post("/orders", data).then((r) => r.data);
export const getOrders = () => api.get("/orders").then((r) => r.data);
export const getOrder = (id) => api.get(`/orders/${id}`).then((r) => r.data);
export const cancelOrder = (id, reason) => api.post(`/orders/${id}/cancel`, { reason }).then((r) => r.data);

// ---------- Payments ----------
export const getPaymentCapabilities = () => api.get("/payments/capabilities").then((r) => r.data);
export const createPaymentOrder = (orderId, choices = {}) =>
  api.post(`/payments/order/${orderId}`, choices).then((r) => r.data);
export const verifyPayment = (data) => api.post("/payments/verify", data).then((r) => r.data);
export const getPaymentStatus = (orderId) => api.get(`/payments/status/${orderId}`).then((r) => r.data);

// ---------- Admin ----------
export const getAdminStats = () => api.get("/admin/stats").then((r) => r.data);
export const getAdminProducts = (q) => api.get("/admin/products", { params: q ? { q } : {} }).then((r) => r.data);
export const createAdminProduct = (data) => api.post("/admin/products", data).then((r) => r.data);
export const updateAdminProduct = (id, data) => api.patch(`/admin/products/${id}`, data).then((r) => r.data);
export const deactivateAdminProduct = (id) => api.delete(`/admin/products/${id}`).then((r) => r.data);
export const adjustAdminStock = (id, data) => api.post(`/admin/products/${id}/stock`, data).then((r) => r.data);
export const getAdminCategories = () => api.get("/admin/categories").then((r) => r.data);
export const getAdminOrders = (status) =>
  api.get("/admin/orders", { params: status ? { status } : {} }).then((r) => r.data);
export const getAdminOrder = (id) => api.get(`/admin/orders/${id}`).then((r) => r.data);
export const advanceAdminOrder = (id, status) =>
  api.patch(`/admin/orders/${id}/status`, { status }).then((r) => r.data);
export const cancelAdminOrder = (id, reason) =>
  api.post(`/admin/orders/${id}/cancel`, { reason }).then((r) => r.data);
export const getAdminPayments = () => api.get("/admin/payments").then((r) => r.data);

// ---------- Assistant ----------
export const sendChatMessage = (message, context) =>
  api.post("/assistant", { message, context }).then((r) => r.data);

export default api;
