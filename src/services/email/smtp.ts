import nodemailer, { type Transporter } from "nodemailer";
import {
  SMTP_FROM,
  SMTP_HOST,
  SMTP_PASS,
  SMTP_PORT,
  SMTP_SECURE,
  SMTP_USER,
} from "../../config/env.js";
import type { OutgoingEmail } from "./resend.js";

let transporter: Transporter | undefined;

const getTransporter = (): Transporter => {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) {
    throw new Error("SMTP password-reset email is not configured.");
  }

  transporter ??= nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    requireTLS: !SMTP_SECURE,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  return transporter;
};

/** Send a password reset email through SMTP, respecting the test redirect. */
export const sendPasswordResetEmail = async (
  email: OutgoingEmail,
): Promise<void> => {
  const from = SMTP_FROM;
  if (!from) throw new Error("SMTP password-reset sender is not configured.");

  await getTransporter().sendMail({
    from,
    to: email.to,
    subject: email.subject,
    text: email.text,
    ...(email.html ? { html: email.html } : {}),
  });
};
