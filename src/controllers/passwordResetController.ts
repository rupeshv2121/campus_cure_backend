import type { Request, Response } from "express";
import {
  PasswordResetUnavailableError,
  requestPasswordReset,
  resetPassword,
} from "../services/auth/passwordReset.js";

export const requestPasswordResetController = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: "Enter a valid email address." });
    return;
  }

  try {
    await requestPasswordReset(email);
    res.json({
      message:
        "If an account exists for that email, a password reset link has been sent.",
    });
  } catch (error) {
    if (error instanceof PasswordResetUnavailableError) {
      res.status(503).json({
        error:
          "Password reset email is not configured. Contact the administrator.",
      });
      return;
    }

    console.error(
      "[CC-72] password reset request failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    res.status(500).json({ error: "Unable to request a password reset." });
  }
};

export const completePasswordResetController = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";

  if (!token || !password) {
    res.status(400).json({ error: "Reset link and new password are required." });
    return;
  }

  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    res.status(400).json({
      error: "Password must be at least 8 characters and no more than 72 bytes.",
    });
    return;
  }

  try {
    const reset = await resetPassword(token, password);
    if (!reset) {
      res.status(400).json({ error: "This password reset link is invalid or expired." });
      return;
    }

    res.json({ message: "Password updated. You can now sign in." });
  } catch (error) {
    console.error(
      "[CC-72] password reset completion failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    res.status(500).json({ error: "Unable to reset the password." });
  }
};
