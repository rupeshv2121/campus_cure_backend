/**
 * Recount the denormalised vote and answer counters from the rows they count.
 *
 *   npx tsx src/scripts/reconcileCounters.ts            # report only
 *   npx tsx src/scripts/reconcileCounters.ts --apply    # fix them
 *
 * Why it exists (2026-10-04):
 *  - Doubt.upVoteCount was also incremented by votes on the doubt's ANSWERS,
 *    so the "Upvote this doubt" button showed an inflated number. Fixed in
 *    code; this repairs the stored values.
 *  - The demo seed used to write random vote counts with no vote rows behind
 *    them. Applying this to seeded data sets those to the real number of
 *    votes - usually 0. Reseed first if the demo should look busy (the seed
 *    now creates real votes).
 */

import "dotenv/config";
import { prisma } from "../config/database.js";

const apply = process.argv.includes("--apply");

const report = await prisma.$queryRaw<
  Array<{ kind: string; total: number; wrong: number }>
>`
  SELECT 'Doubt.upVoteCount' AS kind, COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE d."upVoteCount" <>
           (SELECT COUNT(*) FROM "DoubtUpvote" u WHERE u."doubtId" = d.id))::int AS wrong
    FROM "Doubt" d
  UNION ALL
  SELECT 'Answer.upvotes', COUNT(*)::int,
         COUNT(*) FILTER (WHERE a.upvotes <>
           (SELECT COUNT(*) FROM "AnswerUpvote" u WHERE u."answerId" = a.id))::int
    FROM "Answer" a
  UNION ALL
  SELECT 'Doubt.answerCount', COUNT(*)::int,
         COUNT(*) FILTER (WHERE d."answerCount" <>
           (SELECT COUNT(*) FROM "Answer" a WHERE a."doubtId" = d.id))::int
    FROM "Doubt" d`;

for (const row of report) {
  console.log(`${row.kind.padEnd(20)} ${row.wrong} of ${row.total} out of step`);
}

const mismatches = await prisma.$queryRaw<
  Array<{ kind: string; id: string; stored: number; expected: number }>
>`
  SELECT 'Doubt.upVoteCount' AS kind, d.id,
         d."upVoteCount" AS stored, COUNT(u.id)::int AS expected
    FROM "Doubt" d
    LEFT JOIN "DoubtUpvote" u ON u."doubtId" = d.id
   GROUP BY d.id, d."upVoteCount"
  HAVING d."upVoteCount" <> COUNT(u.id)
  UNION ALL
  SELECT 'Answer.upvotes', a.id, a.upvotes, COUNT(u.id)::int
    FROM "Answer" a
    LEFT JOIN "AnswerUpvote" u ON u."answerId" = a.id
   GROUP BY a.id, a.upvotes
  HAVING a.upvotes <> COUNT(u.id)
  UNION ALL
  SELECT 'Doubt.answerCount', d.id, d."answerCount", COUNT(a.id)::int
    FROM "Doubt" d
    LEFT JOIN "Answer" a ON a."doubtId" = d.id
   GROUP BY d.id, d."answerCount"
  HAVING d."answerCount" <> COUNT(a.id)
  ORDER BY kind, id`;

if (mismatches.length > 0) {
  console.log("\nMismatched records (kind | id | stored | expected):");
  for (const row of mismatches) {
    console.log(`${row.kind} | ${row.id} | ${row.stored} | ${row.expected}`);
  }
}

if (!apply) {
  console.log("\nReport only. Run with --apply to fix.");
} else {
  const [doubts, answers, counts] = await prisma.$transaction([
    prisma.$executeRaw`
      UPDATE "Doubt" d SET "upVoteCount" =
        (SELECT COUNT(*) FROM "DoubtUpvote" u WHERE u."doubtId" = d.id)
      WHERE d."upVoteCount" <> (SELECT COUNT(*) FROM "DoubtUpvote" u WHERE u."doubtId" = d.id)`,
    prisma.$executeRaw`
      UPDATE "Answer" a SET upvotes =
        (SELECT COUNT(*) FROM "AnswerUpvote" u WHERE u."answerId" = a.id)
      WHERE a.upvotes <> (SELECT COUNT(*) FROM "AnswerUpvote" u WHERE u."answerId" = a.id)`,
    prisma.$executeRaw`
      UPDATE "Doubt" d SET "answerCount" =
        (SELECT COUNT(*) FROM "Answer" a WHERE a."doubtId" = d.id)
      WHERE d."answerCount" <> (SELECT COUNT(*) FROM "Answer" a WHERE a."doubtId" = d.id)`,
  ]);
  console.log(`\nFixed: ${doubts} doubt vote counts, ${answers} answer vote counts, ${counts} answer counts.`);
}

process.exit(0);
