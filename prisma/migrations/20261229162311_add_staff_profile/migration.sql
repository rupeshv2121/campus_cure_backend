ALTER TYPE "Role" ADD VALUE 'STAFF';

CREATE TABLE "StaffProfile" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "department" TEXT NOT NULL,
  "branch" TEXT NOT NULL,
  "phoneNumber" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "staffRole" TEXT,
  "handlesCategories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "directoryOptIn" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StaffProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StaffProfile_userId_key" ON "StaffProfile"("userId");
CREATE INDEX "StaffProfile_handlesCategories_idx"
  ON "StaffProfile" USING GIN ("handlesCategories");

ALTER TABLE "StaffProfile"
  ADD CONSTRAINT "StaffProfile_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
