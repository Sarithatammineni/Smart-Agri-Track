/**
 * Severe-weather alerts (email + optional SMS via Twilio).
 * Both channels are optional; missing credentials are logged, never simulated.
 */
const { config } = require("../config");

let twilioFactory = null;
try {
  twilioFactory = require("twilio");
} catch {
  twilioFactory = null;
}

function createAlertService({ email, cfg = config } = {}) {
  let twilioClient = null;
  let twilioTried = false;

  function getTwilio() {
    if (twilioTried) return twilioClient;
    twilioTried = true;
    if (!twilioFactory) return null;
    if (cfg.twilio.sid && cfg.twilio.authToken && cfg.twilio.sid.startsWith("AC")) {
      try {
        twilioClient = twilioFactory(cfg.twilio.sid, cfg.twilio.authToken);
      } catch (err) {
        console.warn("[alerts] Twilio initialisation failed:", err.message);
      }
    }
    return twilioClient;
  }

  return {
    async sendSevereWeatherAlert({ farm, user, weather }) {
      const where = farm?.name || farm?.district || "your registered farm location";
      const text =
        `Severe weather near ${where}: ${weather.description} ` +
        `(wind ${weather.windSpeedMs} m/s, temperature ${weather.temperatureC}°C). ` +
        `Please secure equipment and follow official IMD advisories.`;

      const results = { email: { sent: false, reason: "no_address" }, sms: { sent: false, reason: "not_configured" } };

      if (user?.email) {
        results.email = await email
          .send({
            to: user.email,
            subject: "Severe weather alert - Smart Agri Track",
            text: `Hi ${user.name},\n\n${text}\n\n- Smart Agri Track`,
          })
          .catch((err) => ({ sent: false, reason: err.message }));
      }

      const client = getTwilio();
      if (client && user?.phone) {
        try {
          await client.messages.create({
            from: cfg.twilio.phone,
            to: user.phone,
            body: `Smart Agri Track: ${text}`,
          });
          results.sms = { sent: true };
        } catch (err) {
          results.sms = { sent: false, reason: err.message };
        }
      } else if (!client) {
        results.sms = { sent: false, reason: "twilio_not_configured" };
      }

      return results;
    },
  };
}

module.exports = { createAlertService };
