import {
  ApprovalStatus,
  ConversationType,
  NotificationType,
  Role,
} from "@prisma/client";
import { prisma } from "../../config/database.js";
import { createNotification } from "../../utils/notifications.js";

const CHAT_ROLES = [Role.STUDENT, Role.FACULTY];
const MAX_GROUP_MEMBERS = 50;
const MAX_MESSAGE_LENGTH = 4000;
const MAX_MESSAGES_PER_PAGE = 100;

export class MessagingError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "MessagingError";
  }
}

const personSelect = {
  id: true,
  name: true,
  userID: true,
  role: true,
} as const;

const requireMember = async (conversationId: string, userId: string) => {
  const membership = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    select: { id: true },
  });
  if (!membership) throw new MessagingError("Conversation not found", 404);
};

const eligibleUsers = async (ids: string[]) => {
  const users = await prisma.user.findMany({
    where: {
      id: { in: ids },
      role: { in: CHAT_ROLES },
      isActive: true,
      approvalStatus: ApprovalStatus.APPROVED,
      erasedAt: null,
    },
    select: { id: true },
  });

  if (users.length !== ids.length) {
    throw new MessagingError("One or more selected users are unavailable", 400);
  }
};

export const searchChatContacts = (userId: string, search: string) => {
  const term = search.trim().slice(0, 80);

  return prisma.user.findMany({
    where: {
      id: { not: userId },
      role: { in: CHAT_ROLES },
      isActive: true,
      approvalStatus: ApprovalStatus.APPROVED,
      erasedAt: null,
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: "insensitive" as const } },
              { userID: { contains: term, mode: "insensitive" as const } },
            ],
          }
        : {}),
    },
    select: personSelect,
    orderBy: { name: "asc" },
    take: 50,
  });
};

const unreadMessageWhere = (userId: string, conversationIds: string[]) => ({
  conversationId: { in: conversationIds },
  senderId: { not: userId },
  readReceipts: { none: { userId } },
  hiddenFor: { none: { userId } },
  deletedAt: null,
});

export const listConversations = async (userId: string) => {
  const conversations = await prisma.conversation.findMany({
    where: { members: { some: { userId } } },
    orderBy: { updatedAt: "desc" },
    include: {
      members: {
        include: { user: { select: personSelect } },
        orderBy: { joinedAt: "asc" },
      },
      messages: {
        where: { hiddenFor: { none: { userId } } },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          content: true,
          deletedAt: true,
          senderId: true,
          createdAt: true,
        },
      },
    },
    take: 100,
  });

  if (conversations.length === 0) return [];

  const counts = await prisma.chatMessage.groupBy({
    by: ["conversationId"],
    where: unreadMessageWhere(
      userId,
      conversations.map(({ id }) => id),
    ),
    _count: { _all: true },
  });
  const unreadByConversation = new Map(
    counts.map(({ conversationId, _count }) => [
      conversationId,
      _count._all,
    ]),
  );

  return conversations.map((conversation) => ({
    ...conversation,
    unreadCount: unreadByConversation.get(conversation.id) ?? 0,
  }));
};

export const getUnreadMessagesCount = async (userId: string) => {
  const memberships = await prisma.conversationMember.findMany({
    where: { userId },
    select: { conversationId: true },
  });
  if (memberships.length === 0) return 0;

  return prisma.chatMessage.count({
    where: unreadMessageWhere(
      userId,
      memberships.map(({ conversationId }) => conversationId),
    ),
  });
};

export const createDirectConversation = async (
  userId: string,
  otherUserId: string,
) => {
  if (!otherUserId || otherUserId === userId) {
    throw new MessagingError("Choose another user to start a conversation", 400);
  }

  await eligibleUsers([otherUserId]);
  const directKey = [userId, otherUserId].sort().join(":");
  const existing = await prisma.conversation.findUnique({
    where: { directKey },
    include: {
      members: { include: { user: { select: personSelect } } },
    },
  });
  if (existing) return existing;

  try {
    return await prisma.conversation.create({
      data: {
        type: ConversationType.DIRECT,
        directKey,
        createdById: userId,
        members: { create: [{ userId }, { userId: otherUserId }] },
      },
      include: {
        members: { include: { user: { select: personSelect } } },
      },
    });
  } catch (error) {
    if ((error as { code?: string }).code !== "P2002") throw error;

    const raced = await prisma.conversation.findUnique({
      where: { directKey },
      include: {
        members: { include: { user: { select: personSelect } } },
      },
    });
    if (raced) return raced;
    throw error;
  }
};

export const createGroupConversation = async (
  userId: string,
  name: string,
  memberIds: string[],
) => {
  const title = name.trim();
  if (!title || title.length > 80) {
    throw new MessagingError("Group name must be between 1 and 80 characters", 400);
  }
  if (
    !Array.isArray(memberIds) ||
    memberIds.some((id) => typeof id !== "string" || !id.trim())
  ) {
    throw new MessagingError("Group members must be a list of valid user IDs", 400);
  }

  const ids = [...new Set(memberIds)]
    .filter((id) => id !== userId);
  if (ids.length < 2) {
    throw new MessagingError("A group needs at least two other members", 400);
  }
  if (ids.length + 1 > MAX_GROUP_MEMBERS) {
    throw new MessagingError(`A group can have at most ${MAX_GROUP_MEMBERS} members`, 400);
  }

  await eligibleUsers(ids);
  return prisma.conversation.create({
    data: {
      type: ConversationType.GROUP,
      name: title,
      createdById: userId,
      members: { create: [{ userId }, ...ids.map((id) => ({ userId: id }))] },
    },
    include: {
      members: { include: { user: { select: personSelect } } },
    },
  });
};

export const listMessages = async (conversationId: string, userId: string) => {
  await requireMember(conversationId, userId);

  const page = await prisma.chatMessage.findMany({
    where: {
      conversationId,
      hiddenFor: { none: { userId } },
    },
    orderBy: { createdAt: "desc" },
    take: MAX_MESSAGES_PER_PAGE,
    select: { id: true, senderId: true },
  });

  const received = page.filter((message) => message.senderId !== userId);
  if (received.length > 0) {
    await prisma.chatReadReceipt.createMany({
      data: received.map(({ id }) => ({ messageId: id, userId })),
      skipDuplicates: true,
    });
    await prisma.notification.updateMany({
      where: {
        userId,
        type: NotificationType.CHAT_MESSAGE,
        read: false,
        data: { path: ["conversationId"], equals: conversationId },
      },
      data: { read: true },
    });
  }

  const messages = await prisma.chatMessage.findMany({
    where: {
      id: { in: page.map(({ id }) => id) },
      hiddenFor: { none: { userId } },
    },
    orderBy: { createdAt: "asc" },
    include: {
      sender: { select: personSelect },
      readReceipts: {
        include: { user: { select: personSelect } },
        orderBy: { readAt: "asc" },
      },
    },
  });

  return messages.map((message) =>
    message.senderId === userId ? message : { ...message, readReceipts: [] },
  );
};

export const sendMessage = async (
  conversationId: string,
  senderId: string,
  rawContent: string,
) => {
  const content = rawContent.trim();
  if (!content || content.length > MAX_MESSAGE_LENGTH) {
    throw new MessagingError(
      `Message must be between 1 and ${MAX_MESSAGE_LENGTH} characters`,
      400,
    );
  }

  await requireMember(conversationId, senderId);

  const created = await prisma.$transaction(async (tx) => {
    const message = await tx.chatMessage.create({
      data: { conversationId, senderId, content },
      include: {
        sender: { select: personSelect },
        readReceipts: true,
      },
    });
    const conversation = await tx.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
      select: {
        type: true,
        name: true,
        members: { select: { userId: true } },
      },
    });
    return { message, conversation };
  });

  const senderName = created.message.sender.name;
  const groupTitle = created.conversation.name?.trim();
  await Promise.all(
    created.conversation.members
      .filter(({ userId }) => userId !== senderId)
      .map(async ({ userId }) => {
        try {
          await createNotification({
            userId,
            type: NotificationType.CHAT_MESSAGE,
            title:
              created.conversation.type === ConversationType.GROUP
                ? `New message in ${groupTitle || "your group"}`
                : `New message from ${senderName}`,
            message:
              created.conversation.type === ConversationType.GROUP
                ? `${senderName} sent a message in ${groupTitle || "your group"}.`
                : `${senderName} sent you a message.`,
            data: { conversationId, messageId: created.message.id },
            email: false,
          });
        } catch (error) {
          console.error(`[messaging] could not notify user ${userId}:`, error);
        }
      }),
  );

  return created.message;
};

export const deleteMessage = async (
  conversationId: string,
  messageId: string,
  userId: string,
  scope: unknown,
) => {
  await requireMember(conversationId, userId);

  const message = await prisma.chatMessage.findFirst({
    where: { id: messageId, conversationId },
    select: { id: true, senderId: true, deletedAt: true },
  });
  if (!message) throw new MessagingError("Message not found", 404);

  if (scope === "everyone") {
    if (message.senderId !== userId) {
      throw new MessagingError("Only the sender can delete a message for everyone", 403);
    }
    if (!message.deletedAt) {
      await prisma.chatMessage.update({
        where: { id: messageId },
        data: { content: "", deletedAt: new Date() },
      });
    }
    return { deletedForEveryone: true };
  }

  if (scope === "me") {
    await prisma.hiddenChatMessage.upsert({
      where: { messageId_userId: { messageId, userId } },
      create: { messageId, userId },
      update: {},
    });
    return { deletedForMe: true };
  }

  throw new MessagingError("Delete scope must be 'me' or 'everyone'", 400);
};

export const getMessageInfo = async (
  conversationId: string,
  messageId: string,
  userId: string,
) => {
  await requireMember(conversationId, userId);
  const message = await prisma.chatMessage.findFirst({
    where: { id: messageId, conversationId, senderId: userId },
    select: {
      id: true,
      createdAt: true,
      deletedAt: true,
      readReceipts: {
        include: { user: { select: personSelect } },
        orderBy: { readAt: "asc" },
      },
    },
  });
  if (!message) {
    throw new MessagingError("Message info is only available to its sender", 404);
  }
  return message;
};
