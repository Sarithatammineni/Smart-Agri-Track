/**
 * Curated, retrieval-based knowledge base for the farming assistant.
 *
 * Deliberately narrow: general agronomy, how to use the app, and safety escalation.
 * It contains no pesticide/fertiliser dosage tables and no disease diagnoses, because
 * those depend on local conditions/labels and must come from a qualified expert or the
 * product's approved label.
 */

const KNOWLEDGE_BASE = [
  {
    id: "soil-test",
    title: "How to get soil values (N, P, K, pH)",
    keywords: ["soil test", "soil testing", "npk test", "lab test", "where do i get n p k", "soil kit", "soil sample"],
    answer:
      "N, P and K are soil nutrient levels, usually reported in kg/ha, and pH measures acidity/alkalinity. If you have a soil test report, enter those figures directly. Without a test, any value you enter is an estimate, so treat the recommendation as indicative. District soil testing labs and Krishi Vigyan Kendras (KVKs) usually offer low-cost tests; a basic soil test kit can also give a rough reading. Take samples from several spots in the field, mix them, and air-dry before submission.",
  },
  {
    id: "npk-basics",
    title: "What N, P and K do",
    keywords: ["nitrogen", "phosphorus", "potassium", "npk", "what is n", "what is p", "what is k", "nutrient"],
    answer:
      "Nitrogen (N) supports leafy growth and protein formation. Phosphorus (P) supports root development and early establishment. Potassium (K) helps water regulation, grain filling and stress tolerance. Balanced supply matters more than maximising one nutrient; excess nitrogen can cause lodging and delay maturity. For application rates, follow your soil test recommendation or your local extension officer's advice rather than a generic number.",
  },
  {
    id: "ph",
    title: "Soil pH and crop choice",
    keywords: ["ph", "acidic", "alkaline", "lime", "gypsum", "soil acidity"],
    answer:
      "Soil pH controls how readily nutrients become available. Most field crops do best between pH 6 and 7.5. Below about 5.5, phosphorus locks up and aluminium can become toxic; above about 8.5, iron and zinc availability drops. Lime raises pH on acidic soils; gypsum is used for sodic soils. Both need a soil test and expert guidance before application, since the wrong dose can make things worse.",
  },
  {
    id: "crop-recommendation",
    title: "How the crop recommendation works",
    keywords: ["recommendation", "prediction", "how does the model", "confidence", "accuracy", "machine learning"],
    answer:
      "The recommendation comes from a Random Forest classifier trained on a public crop recommendation dataset of about 2200 records across 22 crops. It uses seven inputs: N, P, K, temperature, humidity, pH and rainfall. The confidence score is the model's estimated probability for that crop label, not a guarantee of yield or profit. It does not know your variety, sowing date, irrigation method, pest pressure or local market. Use it to shortlist crops, then confirm with your KVK or agriculture officer.",
  },
  {
    id: "irrigation",
    title: "Irrigation planning",
    keywords: ["irrigation", "watering", "how often water", "drip", "sprinkler", "moisture"],
    answer:
      "Irrigate based on soil moisture at root depth, not a fixed calendar. Check by digging 10-15 cm and squeezing a handful of soil: if it crumbles rather than holding together, it is dry. Early morning or evening irrigation reduces evaporation loss. Drip and mulching cut water use substantially. Avoid irrigating just before expected heavy rain, and never let water stand around the crown of sensitive crops.",
  },
  {
    id: "weather",
    title: "Using the weather page",
    keywords: ["weather", "forecast", "rain", "rainfall", "humidity", "temperature", "gps", "location"],
    answer:
      "Open the Weather page and either allow location access (only when you press the button) or search for your town manually. You will see current conditions with an observation timestamp, a 5-day forecast, and cautious guidance. Current conditions are observations; forecast rows are model estimates and change frequently. Very high wind, heat or humidity warnings are cues to inspect your crop, not instructions to spray anything.",
  },
  {
    id: "pest-safety",
    title: "Pest or disease problems",
    keywords: ["pest", "disease", "insect", "fungus", "fungal", "yellow leaves", "spots on leaves", "wilting", "blight", "aphid", "borer", "worm"],
    answer:
      "I can't diagnose a disease or pest from a description alone - many problems look alike and the wrong treatment wastes money and can harm the crop. Please: (1) photograph affected leaves/plants, (2) note how fast symptoms spread and whether they start low or high on the plant, (3) take a sample to your local Krishi Vigyan Kendra or agriculture extension officer. For any pesticide, use only a product registered for that crop and pest, and follow the label exactly. Do not mix products or increase doses without expert advice.",
  },
  {
    id: "chemical-safety",
    title: "Pesticide and fertiliser safety",
    keywords: ["dosage", "dose", "how much pesticide", "spray", "spraying", "chemical", "insecticide", "herbicide", "safe use"],
    answer:
      "I won't suggest specific chemical doses - the correct product and dose depend on the crop, pest, growth stage and the approved label in your state. Always read the label, wear gloves, a mask and full sleeves, never spray in strong wind or before rain, keep children and animals away, and observe the pre-harvest interval. Store chemicals in their original labelled containers, away from food. If someone is exposed, contact a doctor or poison control immediately.",
  },
  {
    id: "organic",
    title: "Organic matter and compost",
    keywords: ["organic", "compost", "vermicompost", "manure", "mulch", "mulching", "soil health"],
    answer:
      "Adding well-decomposed organic matter improves structure, water holding and microbial activity. Apply compost or vermicompost before sowing and incorporate it into the topsoil. Mulching reduces evaporation and suppresses weeds. Fresh manure should be composted first to avoid burning roots and introducing pathogens. Organic sources release nutrients slowly, so combine them with a soil-test-based nutrient plan.",
  },
  {
    id: "rotation",
    title: "Crop rotation",
    keywords: ["rotation", "same crop", "next crop", "legume", "pulses", "soil fertility"],
    answer:
      "Repeating the same crop builds up pests and depletes specific nutrients. Rotate cereals with pulses (which fix nitrogen), and avoid following one deep-rooted crop with another. A simple pattern is cereal -> legume -> oilseed/vegetable. Keep records of what grew where; the recommendation form accepts a previous crop so the model's shortlist can be read with rotation in mind.",
  },
  {
    id: "seeds",
    title: "Choosing seed",
    keywords: ["seed", "variety", "hybrid", "germination", "sowing", "nursery"],
    answer:
      "Choose a variety recommended for your district and season - the same crop can have very different duration and disease tolerance across regions. Buy from a licensed dealer, check the packet's lot number, germination percentage and expiry date, and keep the bill. Test germination on a small sample if unsure. Sowing depth and spacing should follow the variety's package instructions.",
  },
  {
    id: "marketplace",
    title: "Buying products and the cart",
    keywords: ["shop", "buy", "product", "cart", "marketplace", "order product", "price", "stock"],
    answer:
      "The Marketplace lists sample agricultural products by category, with price per unit and current stock. Add items to your cart, adjust quantities, then choose a delivery address at checkout. Prices and stock are re-checked on the server at checkout, so the amount you pay always matches the catalogue. Catalogue items in this project are sample data, not live merchant inventory.",
  },
  {
    id: "payments",
    title: "Payments and order confirmation",
    keywords: ["payment", "razorpay", "pay", "upi", "card", "checkout failed", "refund"],
    answer:
      "Checkout uses Razorpay in test mode while the project is in development. After payment, the server verifies Razorpay's cryptographic signature before marking the order paid - a browser success message alone is never trusted. If a payment succeeded at Razorpay but your order still shows pending, wait a moment and refresh: the webhook reconciles it automatically. For a duplicate or failed charge, contact support with the order number and the Razorpay payment id.",
  },
  {
    id: "orders",
    title: "Order tracking and cancellation",
    keywords: ["order status", "track", "delivery", "cancel order", "cancel", "shipped", "delivered"],
    answer:
      "Open My Orders to see each order's payment status and fulfilment stage (confirmed, processing, shipped, out for delivery, delivered). Unpaid or newly confirmed orders can be cancelled from the order page, and reserved stock is returned automatically. Once an order has shipped, or if it is already paid, cancellation needs an administrator and a refund. Delivery partner details shown in this project are simulated sample data.",
  },
  {
    id: "account",
    title: "Account and password help",
    keywords: ["account", "password", "login", "log in", "sign up", "forgot", "reset password", "email"],
    answer:
      "Use Forgot password on the login page: a single-use reset link valid for 30 minutes is emailed to you (in local development, without SMTP configured, the link is printed in the server console and shown only in non-production). After a password change, other sessions are signed out. Passwords are stored as bcrypt hashes; nobody on the team can read them.",
  },
  {
    id: "agri-support",
    title: "Where to get local help",
    keywords: ["expert", "officer", "kvk", "extension", "advisory", "help", "who to contact", "government"],
    answer:
      "Your Krishi Vigyan Kendra (KVK), district agriculture officer, or the nearest ICAR institute can give region-specific advice and soil testing. For weather warnings, follow the India Meteorological Department (IMD). For pesticide questions, the Central Insecticides Board and Registration Committee maintains the list of approved products and labels. Take photos, soil test results and a short history of the field when you visit.",
  },
  {
    id: "app-navigation",
    title: "What this app can do",
    keywords: ["what can you do", "help me use", "navigation", "features", "how to use", "dashboard", "pages"],
    answer:
      "Smart Agri Track has: Soil Analysis (7-parameter crop recommendation with confidence and explanations), Weather (GPS or manual location, current conditions, forecast and cautious guidance), Crop Guide (general growing information), Marketplace (sample catalog, cart, checkout), My Orders (payment and fulfilment status) and Profile (farm details, addresses, password). Ask me about any of these, or about general soil, irrigation and crop-care topics.",
  },
];

const GREETING = /^(hi|hello|hey|namaste|good (morning|afternoon|evening))\b/i;

module.exports = { KNOWLEDGE_BASE, GREETING };
