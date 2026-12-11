import { beforeEach, describe, expect, it, vi } from "vitest";

const smtp = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}));

const env = vi.hoisted(() => ({
  SMTP_FROM: "Campus Cure <sender@example.edu>",
  SMTP_HOST: "smtp.example.edu",
  SMTP_PASS: "smtp-password",
  SMTP_PORT: 587,
  SMTP_SECURE: false,
  SMTP_USER: "sender@example.edu",
}));

vi.mock("nodemailer", () => ({
  default: { createTransport: smtp.createTransport },
}));
vi.mock("../../config/env.js", () => env);

beforeEach(() => {
  vi.clearAllMocks();
  smtp.createTransport.mockReturnValue({ sendMail: smtp.sendMail });
  smtp.sendMail.mockResolvedValue({});
});

describe("password reset SMTP delivery", () => {
  it("uses configured STARTTLS and sends to the account email directly", async () => {
    const { sendPasswordResetEmail } = await import(
      "../../services/email/smtp.js"
    );

    await sendPasswordResetEmail({
      to: "account-holder@example.edu",
      subject: "Reset your password",
      text: "Reset link",
    });

    expect(smtp.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.example.edu",
        port: 587,
        secure: false,
        requireTLS: true,
      }),
    );
    expect(smtp.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "Campus Cure <sender@example.edu>",
        to: "account-holder@example.edu",
        subject: "Reset your password",
      }),
    );
  });
});
