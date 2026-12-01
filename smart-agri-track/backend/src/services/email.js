/**
 * Optional transactional email via SMTP (Nodemailer).
 * When SMTP credentials are absent the service reports `configured: false` and callers
 * log instead of pretending a message was delivered.
 */
const { config } = require("../config");

let nodemailer = null;
try {
  nodemailer = require("nodemailer");
} catch {
  nodemailer = null;
}

function createEmailService(cfg = config.email) {
  const configured = Boolean(nodemailer && cfg.host && cfg.user && cfg.pass);
  let transport = null;

  function getTransport() {
    if (!configured) return null;
    if (!transport) {
      transport = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: { user: cfg.user, pass: cfg.pass },
      });
    }
    return transport;
  }

  return {
    isConfigured: () => configured,
    async send({ to, subject, text, html }) {
      const tx = getTransport();
      if (!tx) {
        console.log(`[email] SMTP not configured - skipped "${subject}" to ${to}`);
        return { sent: false, reason: "smtp_not_configured" };
      }
      await tx.sendMail({ from: cfg.from || cfg.user, to, subject, text, html });
      return { sent: true };
    },
  };
}

module.exports = { createEmailService };
