import "dotenv/config";
import { prisma } from "./src/config/database.js";
const rows = await prisma.user.findMany({
  where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } },
  select: { email: true, userID: true, name: true, role: true, approvalStatus: true, isActive: true, erasedAt: true },
  orderBy: { role: "desc" },
});
console.table(rows);
await prisma.$disconnect();
