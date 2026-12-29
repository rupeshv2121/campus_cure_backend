import { Role } from "@prisma/client";
import type { Response } from "express";
import { prisma } from "../../config/database.js";
import type { AuthRequest } from "../../types/index.js";
import { isTenDigitPhoneNumber } from "../faculty/shared.js";
import { isRoutableCategory } from "../../services/staff/routing.js";

export const getStaffProfile = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    if (req.user!.role !== Role.STAFF) {
      res.status(403).json({ error: "Staff profile access denied" });
      return;
    }

    const profile = await prisma.staffProfile.findUnique({
      where: { userId: req.user!.id },
      include: {
        user: {
          select: { id: true, name: true, email: true, userID: true },
        },
      },
    });

    if (!profile) {
      res.status(404).json({ error: "Staff profile not found" });
      return;
    }

    res.json({ profile });
  } catch (error) {
    console.error("Get staff profile error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const updateStaffProfile = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    if (req.user!.role !== Role.STAFF) {
      res.status(403).json({ error: "Staff profile access denied" });
      return;
    }

    const {
      department,
      branch,
      phoneNumber,
      address,
      staffRole,
      handlesCategories,
      directoryOptIn,
    } = req.body;
    const data: {
      department?: string;
      branch?: string;
      phoneNumber?: string;
      address?: string;
      staffRole?: string | null;
      handlesCategories?: string[];
      directoryOptIn?: boolean;
    } = {};

    if (department !== undefined) data.department = String(department).trim();
    if (branch !== undefined) data.branch = String(branch).trim();
    if (address !== undefined) data.address = String(address).trim();
    if (phoneNumber !== undefined) {
      const phone = String(phoneNumber).trim();
      if (phone && !isTenDigitPhoneNumber(phone)) {
        res.status(400).json({ error: "Phone number must be exactly 10 digits" });
        return;
      }
      data.phoneNumber = phone;
    }
    if (staffRole !== undefined) {
      data.staffRole = String(staffRole).trim().slice(0, 80) || null;
    }
    if (handlesCategories !== undefined) {
      if (!Array.isArray(handlesCategories)) {
        res.status(400).json({ error: "handlesCategories must be an array" });
        return;
      }
      const categories = [
        ...new Set(
          handlesCategories
            .filter((category): category is string => typeof category === "string")
            .filter(isRoutableCategory),
        ),
      ];
      data.handlesCategories = categories;
    }
    if (directoryOptIn !== undefined) {
      if (typeof directoryOptIn !== "boolean") {
        res.status(400).json({ error: "directoryOptIn must be a boolean" });
        return;
      }
      data.directoryOptIn = directoryOptIn;
    }

    const profile = await prisma.staffProfile.upsert({
      where: { userId: req.user!.id },
      create: {
        userId: req.user!.id,
        department: data.department ?? "Not Set",
        branch: data.branch ?? "Not Set",
        phoneNumber: data.phoneNumber ?? "Not Set",
        address: data.address ?? "Not Set",
        staffRole: data.staffRole ?? null,
        handlesCategories: data.handlesCategories ?? [],
        directoryOptIn: data.directoryOptIn ?? false,
      },
      update: data,
    });

    res.json({ profile });
  } catch (error) {
    console.error("Update staff profile error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};
