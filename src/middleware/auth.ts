import { ApprovalStatus, Role } from "@prisma/client";
import type { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import { JWT_SECRET, prisma } from "../config/database.js";
import { setContextUser } from "../services/observability/requestContext.js";
import type { AuthRequest } from "../types/index.js";

// Authentication Middleware
export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const token = req.headers.authorization?.split(" ")[1]; // Bearer <token>

    if (!token) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    const decoded = jwt.verify(token, JWT_SECRET) as {
      id: string;
      role: Role;
      userID: string;
      university?: string;
    };

    // Verify user exists and is active
    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
    });

    if (
      !user ||
      !user.isActive ||
      user.approvalStatus !== ApprovalStatus.APPROVED
    ) {
      res.status(401).json({ error: "Account is not active or approved." });
      return;
    }

    req.user = {
      id: user.id,
      role: user.role,
      userID: user.userID,
      university: user.university,
    };

    // CC-05: from here on every log line and error report for this request
    // carries who made it. The id only - never the name or email, which are
    // personal data that CC-64's erasure path cannot reach once copied into
    // a log aggregator.
    setContextUser(user.id, user.role);

    next();
  } catch (error) {
    res.status(401).json({ error: "Invalid or expired token" });
  }
};

// Role-based Authorization Middleware
export const authorize = (...roles: Role[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: "Access denied" });
      return;
    }
    next();
  };
};
