import nodemailer from "nodemailer";

/**
 * Sends mail through any SMTP account (a Gmail app password, Brevo, Resend,
 * ...). Returns null when SMTP isn't configured, so email is simply skipped.
 */
export function mailer() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  const port = Number(SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  const from = EMAIL_FROM ?? SMTP_USER;
  return (mail: { to: string; subject: string; text: string; html: string }) => transport.sendMail({ from, ...mail });
}
