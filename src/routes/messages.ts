import { Role } from "@prisma/client";
import { Router } from "express";
import type { Response } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createDirectConversation,
  createGroupConversation,
  deleteMessage,
  getUnreadMessagesCount,
  getMessageInfo,
  listConversations,
  listMessages,
  MessagingError,
  searchChatContacts,
  sendMessage,
} from "../services/messaging/messaging.js";
import type { AuthRequest } from "../types/index.js";

const router = Router();
const chatAccess = [Role.STUDENT, Role.FACULTY];

const handleError = (res: Response, error: unknown) => {
  if (error instanceof MessagingError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  const code = (error as { code?: string })?.code;
  if (code === "P2021" || code === "P2022") {
    console.error("[messaging] database migration is not applied:", error);
    res.status(503).json({
      error:
        "Messaging database is not initialized. Apply migration 20261212080000_chat_messaging to the backend database.",
    });
    return;
  }
  console.error("[messaging] request failed:", error);
  res.status(500).json({ error: "Internal server error" });
};

router.use(authenticate, authorize(...chatAccess));

router.get("/contacts", async (req: AuthRequest, res: Response) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search : "";
    res.json({ contacts: await searchChatContacts(req.user!.id, search) });
  } catch (error) {
    handleError(res, error);
  }
});

router.get("/conversations", async (req: AuthRequest, res: Response) => {
  try {
    res.json({ conversations: await listConversations(req.user!.id) });
  } catch (error) {
    handleError(res, error);
  }
});

router.get("/unread-count", async (req: AuthRequest, res: Response) => {
  try {
    res.json({ count: await getUnreadMessagesCount(req.user!.id) });
  } catch (error) {
    handleError(res, error);
  }
});

router.post("/conversations/direct", async (req: AuthRequest, res: Response) => {
  try {
    const { userId } = req.body ?? {};
    if (typeof userId !== "string") {
      res.status(400).json({ error: "A userId is required" });
      return;
    }
    res.status(201).json({
      conversation: await createDirectConversation(req.user!.id, userId),
    });
  } catch (error) {
    handleError(res, error);
  }
});

router.post("/conversations/groups", async (req: AuthRequest, res: Response) => {
  try {
    const { name, memberIds } = req.body ?? {};
    if (typeof name !== "string" || !Array.isArray(memberIds)) {
      res.status(400).json({ error: "A group name and memberIds list are required" });
      return;
    }
    res.status(201).json({
      conversation: await createGroupConversation(req.user!.id, name, memberIds),
    });
  } catch (error) {
    handleError(res, error);
  }
});

router.get(
  "/conversations/:conversationId/messages",
  async (req: AuthRequest, res: Response) => {
    try {
      res.json({
        messages: await listMessages(
          req.params.conversationId as string,
          req.user!.id,
        ),
      });
    } catch (error) {
      handleError(res, error);
    }
  },
);

router.post(
  "/conversations/:conversationId/messages",
  async (req: AuthRequest, res: Response) => {
    try {
      const { content } = req.body ?? {};
      if (typeof content !== "string") {
        res.status(400).json({ error: "Message content is required" });
        return;
      }
      res.status(201).json({
        message: await sendMessage(
          req.params.conversationId as string,
          req.user!.id,
          content,
        ),
      });
    } catch (error) {
      handleError(res, error);
    }
  },
);

router.get(
  "/conversations/:conversationId/messages/:messageId/info",
  async (req: AuthRequest, res: Response) => {
    try {
      res.json({
        message: await getMessageInfo(
          req.params.conversationId as string,
          req.params.messageId as string,
          req.user!.id,
        ),
      });
    } catch (error) {
      handleError(res, error);
    }
  },
);

router.delete(
  "/conversations/:conversationId/messages/:messageId",
  async (req: AuthRequest, res: Response) => {
    try {
      res.json(
        await deleteMessage(
          req.params.conversationId as string,
          req.params.messageId as string,
          req.user!.id,
          req.body?.scope,
        ),
      );
    } catch (error) {
      handleError(res, error);
    }
  },
);

export default router;
