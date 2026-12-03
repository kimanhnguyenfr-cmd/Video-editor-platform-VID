const nodemailer = require('nodemailer');

const smtpConfigured = !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

let transporter = null;
if (smtpConfigured) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
}

/**
 * Sends the verification code by email if SMTP is configured.
 * Otherwise (local/dev setup with no mail provider), logs it to the
 * server console so the flow stays testable without real email — the
 * caller should surface devCode in the API response only in that case.
 */
async function sendVerificationCode(email, code) {
  if (!transporter) {
    console.log(`[dev-email] Verification code for ${email}: ${code} (no SMTP configured — set SMTP_HOST/SMTP_USER/SMTP_PASS to send real emails)`);
    return { sent: false, dev: true };
  }
  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: email,
    subject: 'Your VID verification code',
    text: `Your verification code is: ${code}\n\nIt expires in 10 minutes.`
  });
  return { sent: true, dev: false };
}

module.exports = { sendVerificationCode, smtpConfigured };
