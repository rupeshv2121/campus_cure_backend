import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  answerCreate: vi.fn(),
  doubtFindUnique: vi.fn(),
  doubtUpdate: vi.fn(),
  facultyProfileUpdate: vi.fn(),
  userFindUnique: vi.fn(),
  transaction: vi.fn(async (operations: Promise<unknown>[]) =>
    Promise.all(operations),
  ),
  bindPostAttachments: vi.fn(),
  notifyDoubtAnswer: vi.fn(),
}));

vi.mock("../../config/database.js", () => ({
  prisma: {
    answer: { create: mocks.answerCreate },
    doubt: {
      findUnique: mocks.doubtFindUnique,
      update: mocks.doubtUpdate,
    },
    facultyProfile: { update: mocks.facultyProfileUpdate },
    user: { findUnique: mocks.userFindUnique },
    $transaction: mocks.transaction,
  },
}));

vi.mock("../../services/storage/attachments.js", () => ({
  AttachmentError: class AttachmentError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
  bindPostAttachments: mocks.bindPostAttachments,
}));

vi.mock("../../utils/notifications.js", () => ({
  notifyDoubtAnswer: mocks.notifyDoubtAnswer,
}));

import { postAnswer } from "../../controllers/faculty/doubts.js";
import type { AuthRequest } from "../../types/index.js";
import type { Response } from "express";

describe("faculty postAnswer rich text", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.doubtFindUnique.mockResolvedValue({
      id: "doubt-1",
      title: "Question",
      postedById: "student-1",
      postedBy: {},
    });
    mocks.userFindUnique.mockResolvedValue({ name: "Faculty" });
    mocks.answerCreate.mockResolvedValue({
      id: "answer-1",
      content: "<p><strong>answer</strong></p>",
      contentFormat: "HTML",
    });
    mocks.doubtUpdate.mockResolvedValue({});
    mocks.facultyProfileUpdate.mockResolvedValue({});
    mocks.bindPostAttachments.mockResolvedValue([]);
    mocks.notifyDoubtAnswer.mockResolvedValue(undefined);
  });

  it("sanitizes HTML and binds uploaded and inline answer attachments", async () => {
    const imageId = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";
    const req = {
      params: { doubtId: "doubt-1" },
      body: {
        content: `<p><strong>answer</strong></p><script>bad()</script><img data-attachment-id="${imageId}" alt="diagram">`,
        contentFormat: "HTML",
        attachmentIds: ["file-1"],
      },
      user: { id: "faculty-1" },
    } as unknown as AuthRequest;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;

    await postAnswer(req, res);

    const createdAnswer = mocks.answerCreate.mock.calls[0]![0];
    expect(createdAnswer.data.contentFormat).toBe("HTML");
    expect(createdAnswer.data.content).toContain("<strong>answer</strong>");
    expect(createdAnswer.data.content).not.toContain("bad()");
    expect(createdAnswer.data.content).toContain(`data-attachment-id="${imageId}"`);
    expect(mocks.bindPostAttachments).toHaveBeenCalledWith({
      entityType: "ANSWER",
      entityId: "answer-1",
      userId: "faculty-1",
      attachmentIds: ["file-1"],
      inlineImageIds: [imageId],
    });
    expect(res.status).toHaveBeenCalledWith(201);
  });
});
