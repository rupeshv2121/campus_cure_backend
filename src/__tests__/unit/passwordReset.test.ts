import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const tx = {
    user: { update: vi.fn() },
    passwordResetToken: {
      deleteMany: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    refreshToken: { deleteMany: vi.fn() },
    emailLoginCode: { deleteMany: vi.fn() },
    mfaChallenge: { deleteMany: vi.fn() },
    faceChallenge: { deleteMany: vi.fn() },
  };
  return {
    tx,
    prisma: {
      ...tx,
      user: { ...tx.user, findFirst: vi.fn() },
      $transaction: vi.fn(async (work: (transaction: typeof tx) => unknown) =>
        work(tx),
      ),
    },
  };
});

const env = vi.hoisted(() => ({
  FRONTEND_URL: "https://campuscure.example",
  PUBLIC_API_URL: "https://api.campuscure.example",
  SMTP_ENABLED: true,
  EMAIL_REDIRECT_TO: undefined as string | undefined,
  SMTP_FROM: "Campus Cure <test@example.edu>",
  SMTP_HOST: "smtp.example.edu",
  SMTP_PASS: "test-password",
  SMTP_PORT: 587,
  SMTP_SECURE: false,
  SMTP_USER: "test@example.edu",
}));
const mail = vi.hoisted(() => ({ sendPasswordResetEmail: vi.fn() }));

vi.mock("../../config/database.js", () => db);
vi.mock("../../config/env.js", () => env);
vi.mock("../../services/email/smtp.js", () => mail);

import {
  PasswordResetUnavailableError,
  requestPasswordReset,
  resetPassword,
} from "../../services/auth/passwordReset.js";

beforeEach(() => {
  vi.clearAllMocks();
  env.SMTP_ENABLED = true;
  env.EMAIL_REDIRECT_TO = undefined;
  db.prisma.$transaction.mockImplementation(
    async (work: (transaction: typeof db.tx) => unknown) => work(db.tx),
  );
  db.prisma.user.findFirst.mockResolvedValue({
    id: "user-1",
    email: "person@example.edu",
  });
  db.tx.passwordResetToken.deleteMany.mockResolvedValue({ count: 1 });
  db.tx.passwordResetToken.create.mockResolvedValue({});
  db.tx.passwordResetToken.findUnique.mockResolvedValue({
    id: "reset-1",
    userId: "user-1",
    expiresAt: new Date(Date.now() + 60_000),
    consumedAt: null,
  });
  db.tx.passwordResetToken.updateMany.mockResolvedValue({ count: 1 });
  db.tx.user.update.mockResolvedValue({ id: "user-1" });
  db.tx.refreshToken.deleteMany.mockResolvedValue({ count: 1 });
  db.tx.emailLoginCode.deleteMany.mockResolvedValue({ count: 0 });
  db.tx.mfaChallenge.deleteMany.mockResolvedValue({ count: 0 });
  db.tx.faceChallenge.deleteMany.mockResolvedValue({ count: 0 });
  mail.sendPasswordResetEmail.mockResolvedValue(undefined);
});

describe("password reset", () => {
  it("emails a single-use link while storing only its hash", async () => {
    await requestPasswordReset("person@example.edu");

    const sentEmail = mail.sendPasswordResetEmail.mock.calls[0]![0];
    const token = new URL(sentEmail.text.match(/https:\/\/\S+/)![0]).searchParams.get(
      "token",
    )!;
    const storedHash = db.tx.passwordResetToken.create.mock.calls[0]![0].data
      .tokenHash;

    expect(token).toHaveLength(43);
    expect(storedHash).toBe(
      createHash("sha256").update(token).digest("hex"),
    );
    expect(storedHash).not.toBe(token);
    expect(sentEmail.to).toBe("person@example.edu");
  });

  it("does not reveal or email for an unknown account", async () => {
    db.prisma.user.findFirst.mockResolvedValueOnce(null);

    await expect(
      requestPasswordReset("missing@example.edu"),
    ).resolves.toBeUndefined();
    expect(mail.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(db.tx.passwordResetToken.create).not.toHaveBeenCalled();
  });

  it("reports when SMTP settings are missing", async () => {
    env.SMTP_ENABLED = false;

    await expect(
      requestPasswordReset("person@example.edu"),
    ).rejects.toBeInstanceOf(PasswordResetUnavailableError);
    expect(db.prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it("changes the password once and revokes existing credential challenges", async () => {
    const token = "a".repeat(43);

    await expect(resetPassword(token, "new-password-123")).resolves.toBe(true);
    expect(db.tx.passwordResetToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          consumedAt: null,
          expiresAt: expect.objectContaining({ gt: expect.any(Date) }),
        }),
      }),
    );
    expect(db.tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-1" },
        data: { password: expect.any(String) },
      }),
    );
    expect(db.tx.refreshToken.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
    expect(db.tx.emailLoginCode.deleteMany).toHaveBeenCalled();
    expect(db.tx.mfaChallenge.deleteMany).toHaveBeenCalled();
    expect(db.tx.faceChallenge.deleteMany).toHaveBeenCalled();
  });

  it("rejects expired or already-consumed links without changing credentials", async () => {
    db.tx.passwordResetToken.findUnique.mockResolvedValueOnce({
      id: "reset-1",
      userId: "user-1",
      expiresAt: new Date(Date.now() - 1),
      consumedAt: null,
    });

    await expect(resetPassword("expired-token", "new-password-123")).resolves.toBe(
      false,
    );
    expect(db.tx.user.update).not.toHaveBeenCalled();
  });
});
