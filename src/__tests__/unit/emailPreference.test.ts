import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../config/database.js", async () => {
  const { prismaMock } = await import("../helpers/prismaMock.js");
  return { prisma: prismaMock, JWT_SECRET: process.env.JWT_SECRET };
});

import request from "supertest";
import app from "../../app.js";
import { bearerFor, userForRole } from "../helpers/auth.js";
import { prismaMock, resetMockState, setMockUser } from "../helpers/prismaMock.js";

const updateUser = prismaMock.user!.update as ReturnType<typeof vi.fn>;

beforeEach(() => {
  resetMockState();
  vi.clearAllMocks();
});

describe("PATCH /api/notifications/email-preference", () => {
  it("updates only the authenticated user's email setting", async () => {
    const user = userForRole("STUDENT");
    setMockUser(user);
    updateUser.mockResolvedValueOnce({ emailNotifications: false });

    const response = await request(app)
      .patch("/api/notifications/email-preference")
      .set(...bearerFor(user))
      .send({ enabled: false });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ emailNotifications: false });
    expect(updateUser).toHaveBeenCalledWith({
      where: { id: user.id },
      data: { emailNotifications: false },
      select: { emailNotifications: true },
    });
  });

  it("rejects non-boolean values without writing", async () => {
    const user = userForRole("STUDENT");
    setMockUser(user);

    const response = await request(app)
      .patch("/api/notifications/email-preference")
      .set(...bearerFor(user))
      .send({ enabled: "false" });

    expect(response.status).toBe(400);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("requires authentication", async () => {
    const response = await request(app)
      .patch("/api/notifications/email-preference")
      .send({ enabled: false });

    expect(response.status).toBe(401);
    expect(updateUser).not.toHaveBeenCalled();
  });
});
