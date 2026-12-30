/**
 * CC-12: AI answer draft generation.
 *
 * The guarantees that matter are the ones that stop this feature doing harm:
 * no draft without grounding, and no empty draft ever stored.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const chat = vi.hoisted(() => ({ completeWithFallback: vi.fn() }));
const repo = vi.hoisted(() => ({ findSimilarDoubtsToDoubt: vi.fn() }));
const searchRepo = vi.hoisted(() => ({ fullTextSearchDoubts: vi.fn() }));
const db = vi.hoisted(() => ({
  prisma: {
    doubt: { findMany: vi.fn() },
    answer: { findMany: vi.fn() },
    answerDraft: { findMany: vi.fn(), upsert: vi.fn() },
  },
}));

vi.mock("../../services/ai/chat/index.js", () => chat);
vi.mock("../../repositories/embeddingRepository.js", () => repo);
vi.mock("../../repositories/searchRepository.js", () => searchRepo);
vi.mock("../../config/database.js", () => db);
vi.mock("../../config/env.js", () => ({
  AI_ENABLED: true,
  DRAFT_DELAY_HOURS: 24,
  GROUNDING_SIMILARITY_THRESHOLD: 0.45,
}));

import {
  generateDraftForDoubt,
  runDraftGeneration,
} from "../../services/ai/answerDraft.js";

const doubt = {
  id: "d1",
  title: "How do hash tables handle collisions?",
  description: "Confused between chaining and open addressing.",
  subject: "DSA",
};

const groundingAnswer = (id: string) => ({
  id,
  content: `Approved answer ${id} about collision handling.`,
  isVerified: true,
  upvotes: 3,
  doubt: { title: "Hash table collisions" },
});

beforeEach(() => {
  vi.clearAllMocks();
  repo.findSimilarDoubtsToDoubt.mockResolvedValue([
    { id: "d2", distance: 0.3 },
    { id: "d3", distance: 0.4 },
  ]);
  searchRepo.fullTextSearchDoubts.mockResolvedValue([]);
  db.prisma.answer.findMany.mockResolvedValue([groundingAnswer("a1")]);
  chat.completeWithFallback.mockResolvedValue({
    content: "Collisions are handled by chaining or open addressing.",
    provider: "groq",
    model: "openai/gpt-oss-120b",
  });
  db.prisma.answerDraft.upsert.mockResolvedValue({});
  db.prisma.answerDraft.findMany.mockResolvedValue([]);
});

describe("generateDraftForDoubt", () => {
  it("stores a draft grounded in approved answers", async () => {
    const result = await generateDraftForDoubt(doubt);

    expect(result.created).toBe(true);
    expect(db.prisma.answerDraft.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          doubtId: "d1",
          sourceIds: ["a1"],
          model: "groq/openai/gpt-oss-120b",
        }),
      }),
    );
  });

  it("only grounds on APPROVED answers", async () => {
    await generateDraftForDoubt(doubt);

    expect(db.prisma.answer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ approvalStatus: "APPROVED" }),
      }),
    );
  });

  it("looks for grounding similar to this doubt, within its subject", async () => {
    await generateDraftForDoubt(doubt);

    expect(repo.findSimilarDoubtsToDoubt).toHaveBeenCalledWith(
      "d1",
      expect.objectContaining({ subject: "DSA" }),
    );
  });

  /**
   * Regression for a real failure seen on seeded data: a doubt about clustered
   * indexes was grounded on an answer about SQL JOINs — same subject, unrelated
   * topic — and the model produced a draft saying the references did not cover
   * the question. That wastes a reviewer's time, so grounding needs a floor,
   * not just a ranking.
   */
  it("applies a relevance floor, not just a ranking", async () => {
    await generateDraftForDoubt(doubt);

    const options = repo.findSimilarDoubtsToDoubt.mock.calls[0]![1];
    // 0.45 similarity == 0.55 cosine distance.
    expect(options.maxDistance).toBeCloseTo(0.55, 10);
  });

  /**
   * The defining rule of this spec. A grounded-answer feature that
   * free-generates when it finds no grounding is just free generation.
   */
  describe("no grounding means no draft", () => {
    it("does not generate when nothing clears the relevance floor", async () => {
      repo.findSimilarDoubtsToDoubt.mockResolvedValue([]);

      const result = await generateDraftForDoubt(doubt);

      expect(result.created).toBe(false);
      expect(chat.completeWithFallback).not.toHaveBeenCalled();
      expect(db.prisma.answerDraft.upsert).not.toHaveBeenCalled();
    });

    it("does not generate when similar doubts have no approved answers", async () => {
      db.prisma.answer.findMany.mockResolvedValue([]);

      const result = await generateDraftForDoubt(doubt);

      expect(result.created).toBe(false);
      expect(result.reason).toMatch(/no grounding/i);
      expect(chat.completeWithFallback).not.toHaveBeenCalled();
    });
  });

  describe("on-demand faculty fallback (allowFallback: true)", () => {
    it("falls back to FTS approved answers when vector grounding is empty", async () => {
      repo.findSimilarDoubtsToDoubt.mockResolvedValue([]);
      searchRepo.fullTextSearchDoubts.mockResolvedValue([
        { id: "d-fts", rank: 0.7 },
      ]);
      db.prisma.answer.findMany.mockResolvedValue([groundingAnswer("a-fts")]);

      const result = await generateDraftForDoubt(doubt, {
        allowFallback: true,
      });

      expect(result.created).toBe(true);
      expect(searchRepo.fullTextSearchDoubts).toHaveBeenCalledWith(
        expect.stringContaining("hash tables"),
        { subject: "DSA", excludeId: "d1" },
        expect.any(Number),
      );
      expect(db.prisma.answerDraft.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ sourceIds: ["a-fts"] }),
        }),
      );
    });

    it("generates an ungrounded AI suggestion when no campus answers match", async () => {
      repo.findSimilarDoubtsToDoubt.mockResolvedValue([]);
      searchRepo.fullTextSearchDoubts.mockResolvedValue([]);
      db.prisma.answer.findMany.mockResolvedValue([]);

      const result = await generateDraftForDoubt(doubt, {
        allowFallback: true,
      });

      expect(result.created).toBe(true);
      expect(chat.completeWithFallback).toHaveBeenCalled();
      expect(db.prisma.answerDraft.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ sourceIds: [] }),
        }),
      );
    });
  });

  describe("never stores a non-answer", () => {
    it("stores nothing when every provider fails", async () => {
      chat.completeWithFallback.mockResolvedValue(null);

      const result = await generateDraftForDoubt(doubt);

      expect(result.created).toBe(false);
      expect(db.prisma.answerDraft.upsert).not.toHaveBeenCalled();
    });

    it("stores nothing when the model returns whitespace", async () => {
      chat.completeWithFallback.mockResolvedValue({
        content: "   \n  ",
        provider: "groq",
        model: "m",
      });

      const result = await generateDraftForDoubt(doubt);

      expect(result.created).toBe(false);
      expect(db.prisma.answerDraft.upsert).not.toHaveBeenCalled();
    });
  });

  it("never throws, whatever fails underneath", async () => {
    repo.findSimilarDoubtsToDoubt.mockRejectedValue(new Error("db down"));

    await expect(generateDraftForDoubt(doubt)).resolves.toMatchObject({
      created: false,
    });
  });

  it("sends the grounding material to the model", async () => {
    await generateDraftForDoubt(doubt);

    const messages = chat.completeWithFallback.mock.calls[0]![0];
    const userPrompt = messages[1].content;
    expect(userPrompt).toContain("Approved answer a1");
    expect(userPrompt).toContain(doubt.title);
  });

  it("budgets enough tokens for a reasoning model to produce content", async () => {
    await generateDraftForDoubt(doubt);

    const options = chat.completeWithFallback.mock.calls[0]![1];
    // gpt-oss spends part of this on reasoning before writing anything; a small
    // budget silently yields empty content.
    expect(options.maxTokens).toBeGreaterThanOrEqual(1000);
  });
});

describe("runDraftGeneration", () => {
  it("reports how many were skipped for lack of grounding", async () => {
    db.prisma.doubt.findMany.mockResolvedValue([
      doubt,
      { ...doubt, id: "d9", title: "Unrelated" },
    ]);
    repo.findSimilarDoubtsToDoubt
      .mockResolvedValueOnce([{ id: "d2", distance: 0.3 }])
      .mockResolvedValueOnce([]);

    const result = await runDraftGeneration(5);

    expect(result).toEqual({ considered: 2, created: 1, skipped: 1 });
  });

  it("only considers doubts with no answers at all", async () => {
    db.prisma.doubt.findMany.mockResolvedValue([]);

    await runDraftGeneration(5);

    expect(db.prisma.doubt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ answers: { none: {} } }),
      }),
    );
  });
});
