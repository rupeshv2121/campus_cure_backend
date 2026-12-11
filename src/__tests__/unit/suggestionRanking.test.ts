import { describe, expect, it } from "vitest";
import { rankByFacultyAnswerSignals } from "../../services/search/suggestionRanking.js";

describe("rankByFacultyAnswerSignals", () => {
  it("prioritises faculty-verified answers, then faculty responses, preserving relevance within tiers", () => {
    const ranked = rankByFacultyAnswerSignals(
      [
        { id: "ordinary" },
        { id: "faculty-response" },
        { id: "verified" },
        { id: "faculty-approved" },
        { id: "also-ordinary" },
      ],
      [
        {
          id: "faculty-response",
          hasFacultyVerifiedAnswer: false,
          hasFacultyApprovedAnswer: false,
          hasFacultyResponse: true,
        },
        {
          id: "verified",
          hasFacultyVerifiedAnswer: true,
          hasFacultyApprovedAnswer: false,
          hasFacultyResponse: false,
        },
        {
          id: "faculty-approved",
          hasFacultyVerifiedAnswer: false,
          hasFacultyApprovedAnswer: true,
          hasFacultyResponse: false,
        },
      ],
    );

    expect(ranked.map((doubt) => doubt.id)).toEqual([
      "verified",
      "faculty-approved",
      "faculty-response",
      "ordinary",
      "also-ordinary",
    ]);
  });
});
