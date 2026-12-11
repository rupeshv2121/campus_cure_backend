import bcrypt from "bcrypt";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../../config/database.js";
import { FRONTEND_URL, SMTP_ENABLED } from "../../config/env.js";
import { sendPasswordResetEmail } from "../email/smtp.js";
import { escapeHtml } from "../email/templates.js";

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const DEFAULT_FRONTEND_URL = "https://campus-cure-frontend.vercel.app";

const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

export class PasswordResetUnavailableError extends Error {
  constructor() {
    super("Password reset SMTP is not configured.");
    this.name = "PasswordResetUnavailableError";
  }
}

/**
 * Queue no credentials in the database or outbox: the raw token only travels
 * directly to the mail provider, while the database stores its hash.
 */
export const requestPasswordReset = async (email: string): Promise<void> => {
  if (!SMTP_ENABLED) throw new PasswordResetUnavailableError();

  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, erasedAt: null },
    select: { id: true, email: true },
  });

  if (!user) return;

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.deleteMany({ where: { userId: user.id } });
    await tx.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    });
  });

  const resetUrl = `${(FRONTEND_URL ?? DEFAULT_FRONTEND_URL).replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;

  try {
    await sendPasswordResetEmail({
      to: user.email,
      subject: "Reset your CampusCure password",
      text:
        `Use this link to reset your CampusCure password: ${resetUrl}\n\n` +
        "This link expires in 30 minutes and can only be used once. " +
        "If you did not request a reset, you can ignore this email.",
      html:
        `<p>We received a request to reset your CampusCure password.</p>` +
        `<p><a href="${escapeHtml(resetUrl)}">Reset your password</a></p>` +
        `<p>This link expires in 30 minutes and can only be used once. ` +
        "If you did not request a reset, you can ignore this email.</p>",
    });
  } catch (error) {
    console.error(
      "[CC-72] password reset email failed:",
      error instanceof Error ? error.message : "Unknown email provider error",
    );
    try {
      await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
    } catch (cleanupError) {
      console.error(
        "[CC-72] unused password reset token cleanup failed:",
        cleanupError instanceof Error
          ? cleanupError.message
          : "Unknown database error",
      );
    }
  }
};

export const resetPassword = async (
  token: string,
  password: string,
): Promise<boolean> => {
  const tokenHash = hashToken(token);
  const storedToken = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, expiresAt: true, consumedAt: true },
  });

  if (
    !storedToken ||
    storedToken.consumedAt ||
    storedToken.expiresAt <= new Date()
  ) {
    return false;
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  return prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: storedToken.id,
        userId: storedToken.userId,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { consumedAt: new Date() },
    });

    if (consumed.count !== 1) return false;

    await tx.user.update({
      where: { id: storedToken.userId },
      data: { password: hashedPassword },
      select: { id: true },
    });
    await tx.refreshToken.deleteMany({ where: { userId: storedToken.userId } });
    await tx.emailLoginCode.deleteMany({ where: { userId: storedToken.userId } });
    await tx.mfaChallenge.deleteMany({ where: { userId: storedToken.userId } });
    await tx.faceChallenge.deleteMany({ where: { userId: storedToken.userId } });

    return true;
  });
};
