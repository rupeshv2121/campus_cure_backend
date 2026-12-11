import "dotenv/config";
import {
  ApprovalStatus,
  ComplaintStatus,
  DoubtStatus,
  Role,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import { enqueueEmbedding } from "../repositories/embeddingRepository.js";

const dryRun = process.argv.includes("--dry-run");

const main = async () => {
  const matches = await prisma.user.findMany({
    where: {
      OR: [
        { name: { contains: "Austin", mode: "insensitive" } },
        { email: { contains: "austin", mode: "insensitive" } },
        { userID: { contains: "austin", mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      name: true,
      email: true,
      userID: true,
      role: true,
    },
  });

  if (matches.length === 0) {
    throw new Error("No user matching Austin was found.");
  }
  if (matches.length > 1) {
    throw new Error(
      `Multiple users match Austin:\n${matches
        .map((user) => `- ${user.name} (${user.userID}, ${user.email})`)
        .join("\n")}`,
    );
  }

  const student = matches[0]!;
  if (student.role !== Role.STUDENT) {
    throw new Error(`${student.name} is ${student.role}, not a student.`);
  }

  console.log(`Target: ${student.name} (${student.userID})`);
  if (dryRun) {
    console.log("--dry-run: nothing written.");
    return;
  }

  const doubts = [
    {
      title: "[Austin demo] Binary search lecture revision",
      description: "I am revising binary search for the test. Can someone explain why the search range halves on every iteration?",
      subject: "DSA",
      semester: 3,
    },
    {
      title: "[Austin demo] JOIN result contains NULL values",
      description: "My LEFT JOIN query returns extra rows with NULL fields. Which join should I use to see only matching records?",
      subject: "DBMS",
      semester: 4,
    },
    {
      title: "[Austin demo] Difference between process and thread",
      description: "When should I choose separate processes instead of threads for a small concurrent program?",
      subject: "OS",
      semester: 4,
    },
  ];

  let doubtsCreated = 0;
  for (const [index, seed] of doubts.entries()) {
    const existing = await prisma.doubt.findFirst({
      where: { title: seed.title, postedById: student.id },
      select: { id: true },
    });
    if (existing) continue;

    const doubt = await prisma.doubt.create({
      data: {
        ...seed,
        labels: [seed.subject.toLowerCase()],
        postedById: student.id,
        status: index === 1 ? DoubtStatus.ANSWERED : DoubtStatus.OPEN,
        answerCount: index === 1 ? 1 : 0,
        views: 12 + index * 7,
      },
      select: { id: true },
    });
    doubtsCreated++;
    await enqueueEmbedding("doubt", doubt.id);

    if (index === 1) {
      const faculty = await prisma.user.findFirst({
        where: { role: Role.FACULTY, approvalStatus: ApprovalStatus.APPROVED },
        select: { id: true },
      });
      if (faculty) {
        await prisma.answer.create({
          data: {
            doubtId: doubt.id,
            answeredById: faculty.id,
            content:
              "A LEFT JOIN returns every row from the left table and fills unmatched right-side columns with NULL. Use INNER JOIN when you only want rows that match in both tables.",
            isVerified: true,
          },
        });
      }
    }
  }

  const complaints = [
    {
      title: "[Austin demo] Smart board flickers",
      description: "The smart board display flickers whenever the projector is switched to HDMI.",
      category: "SMART_BOARD",
      priority: 4,
      block: "ML",
      classroomNumber: "ML08",
      status: ComplaintStatus.ASSIGNED,
    },
    {
      title: "[Austin demo] Fan not working",
      description: "The second fan from the door does not start and makes a rattling sound.",
      category: "FAN",
      priority: 3,
      block: "CE",
      classroomNumber: "CE203",
      status: ComplaintStatus.RAISED,
    },
    {
      title: "[Austin demo] Loose seating",
      description: "The front-row desk is unstable and moves while writing.",
      category: "SEATING",
      priority: 2,
      block: "IT",
      classroomNumber: "IT105",
      status: ComplaintStatus.RESOLVED,
      resolutionNote: "Desk bracket tightened and tested.",
    },
  ];

  let complaintsCreated = 0;
  for (const seed of complaints) {
    const existing = await prisma.complaint.findFirst({
      where: { title: seed.title, raisedById: student.id },
      select: { id: true },
    });
    if (existing) continue;

    const complaint = await prisma.complaint.create({
      data: {
        title: seed.title,
        description: seed.description,
        category: seed.category,
        priority: seed.priority,
        block: seed.block,
        classroomNumber: seed.classroomNumber,
        status: seed.status,
        raisedById: student.id,
        ...("resolutionNote" in seed
          ? { resolutionNote: seed.resolutionNote, resolutionDate: new Date() }
          : {}),
      },
      select: { id: true },
    });
    complaintsCreated++;
    await enqueueEmbedding("complaint", complaint.id);
  }

  console.log(`Created: ${doubtsCreated} doubts, ${complaintsCreated} complaints`);
};

main()
  .catch((error) => {
    console.error("Austin seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(process.exitCode ?? 0);
  });
