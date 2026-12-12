import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  prisma: {
    user: { findMany: vi.fn() },
    conversation: {
      findUnique: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    conversationMember: { findUnique: vi.fn(), findMany: vi.fn() },
    chatMessage: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      groupBy: vi.fn(),
      count: vi.fn(),
    },
    chatReadReceipt: { createMany: vi.fn() },
    hiddenChatMessage: { upsert: vi.fn() },
    notification: { updateMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
const notifications = vi.hoisted(() => ({ createNotification: vi.fn() }));

vi.mock("../../config/database.js", () => db);
vi.mock("../../utils/notifications.js", () => notifications);

import {
  deleteMessage,
  getUnreadMessagesCount,
  listMessages,
  MessagingError,
  sendMessage,
} from "../../services/messaging/messaging.js";

beforeEach(() => {
  vi.clearAllMocks();
  db.prisma.conversationMember.findUnique.mockResolvedValue({ id: "membership" });
  db.prisma.chatReadReceipt.createMany.mockResolvedValue({ count: 1 });
  db.prisma.hiddenChatMessage.upsert.mockResolvedValue({});
  db.prisma.notification.updateMany.mockResolvedValue({ count: 1 });
  db.prisma.chatMessage.count.mockResolvedValue(0);
});

describe("messaging access and receipts", () => {
  it("records reads and only returns read details to the sender", async () => {
    const sentReadReceipt = {
      user: { id: "reader", name: "Reader", userID: "reader", role: "STUDENT" },
      readAt: new Date("2026-12-12T00:00:00Z"),
    };
    db.prisma.chatMessage.findMany
      .mockResolvedValueOnce([
        { id: "incoming", senderId: "other" },
        { id: "outgoing", senderId: "me" },
      ])
      .mockResolvedValueOnce([
        {
          id: "incoming",
          senderId: "other",
          readReceipts: [sentReadReceipt],
        },
        {
          id: "outgoing",
          senderId: "me",
          readReceipts: [sentReadReceipt],
        },
      ]);

    const messages = await listMessages("conversation", "me");

    expect(db.prisma.chatReadReceipt.createMany).toHaveBeenCalledWith({
      data: [{ messageId: "incoming", userId: "me" }],
      skipDuplicates: true,
    });
    expect(messages[0]?.readReceipts).toEqual([]);
    expect(messages[1]?.readReceipts).toEqual([sentReadReceipt]);
  });

  it("allows deleting someone else's message only for the current user", async () => {
    db.prisma.chatMessage.findFirst.mockResolvedValue({
      id: "message",
      senderId: "other",
      deletedAt: null,
    });

    await expect(
      deleteMessage("conversation", "message", "me", "everyone"),
    ).rejects.toMatchObject<Partial<MessagingError>>({ status: 403 });

    await expect(
      deleteMessage("conversation", "message", "me", "me"),
    ).resolves.toEqual({ deletedForMe: true });
    expect(db.prisma.hiddenChatMessage.upsert).toHaveBeenCalledOnce();
    expect(db.prisma.chatMessage.update).not.toHaveBeenCalled();
  });

  it("does not allow non-members to inspect or delete conversation messages", async () => {
    db.prisma.conversationMember.findUnique.mockResolvedValue(null);

    await expect(listMessages("private-conversation", "outsider")).rejects
      .toMatchObject<Partial<MessagingError>>({ status: 404 });
    await expect(
      deleteMessage("private-conversation", "message", "outsider", "me"),
    ).rejects.toMatchObject<Partial<MessagingError>>({ status: 404 });
    expect(db.prisma.chatMessage.findMany).not.toHaveBeenCalled();
    expect(db.prisma.chatMessage.findFirst).not.toHaveBeenCalled();
  });

  it("counts unread messages only in the caller's conversations", async () => {
    db.prisma.conversationMember.findMany.mockResolvedValue([
      { conversationId: "conversation-1" },
      { conversationId: "conversation-2" },
    ]);
    db.prisma.chatMessage.count.mockResolvedValue(4);

    await expect(getUnreadMessagesCount("me")).resolves.toBe(4);

    expect(db.prisma.chatMessage.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        conversationId: { in: ["conversation-1", "conversation-2"] },
        senderId: { not: "me" },
        readReceipts: { none: { userId: "me" } },
      }),
    });
  });

  it("notifies each other conversation member when a message is sent", async () => {
    const tx = {
      chatMessage: {
        create: vi.fn().mockResolvedValue({
          id: "message-1",
          sender: { name: "Sender" },
        }),
      },
      conversation: {
        update: vi.fn().mockResolvedValue({
          type: "DIRECT",
          name: null,
          members: [{ userId: "sender" }, { userId: "recipient" }],
        }),
      },
    };
    db.prisma.$transaction.mockImplementation((callback) => callback(tx));
    notifications.createNotification.mockResolvedValue({});

    await sendMessage("conversation-1", "sender", "Hello");

    expect(notifications.createNotification).toHaveBeenCalledOnce();
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "recipient",
        type: "CHAT_MESSAGE",
        title: "New message from Sender",
        email: false,
        data: { conversationId: "conversation-1", messageId: "message-1" },
      }),
    );
  });
});
