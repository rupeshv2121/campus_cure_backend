import { Role } from "@prisma/client";
import type { Request } from "express";

export interface AuthRequest extends Request {
  user?: {
    id: string;
    role: Role;
    userID: string;
    university: string;
  };
}

export interface RejectionHistoryEntry {
  timestamp: string;
  reason: string;
  studentName: string;
}

export interface ComplaintAssignmentHistoryEntry {
  timestamp: string;
  fromAssigneeId: string | null;
  fromAssigneeName: string | null;
  toAssigneeId: string | null;
  toAssigneeName: string | null;
  performedById: string | null;
  performedByRole: string;
  mode: "AUTO" | "ADMIN" | "SUPER_ADMIN";
  note?: string | null;
}

export interface ComplaintResolutionAttempt {
  id: string;
  timestamp: string;
  responderId: string | null;
  responderName: string;
  responderRole: string;
  note: string | null;
  status:
    | "AWAITING_CONFIRMATION"
    | "REJECTED"
    | "CONFIRMED"
    | "CLOSED_BY_ADMIN"
    | "LEGACY";
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  rejectedByName?: string | null;
  confirmedAt?: string | null;
}
