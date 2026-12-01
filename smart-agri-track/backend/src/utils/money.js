/** Money helpers. Everything server-side is integer paise; only the UI divides by 100. */

function rupeesToPaise(rupees) {
  return Math.round(Number(rupees) * 100);
}

function paiseToRupees(paise) {
  return Math.round(Number(paise)) / 100;
}

function formatINR(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paiseToRupees(paise));
}

module.exports = { rupeesToPaise, paiseToRupees, formatINR };
