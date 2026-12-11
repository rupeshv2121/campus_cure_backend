ALTER TABLE "Complaint"
ADD COLUMN "resolutionHistory" JSONB NOT NULL DEFAULT '[]';

UPDATE "Complaint"
SET "resolutionHistory" = jsonb_build_array(
  jsonb_build_object(
    'id', 'legacy-' || "id",
    'timestamp', COALESCE("resolutionDate", "updatedAt", "createdAt")::text,
    'responderId', NULL,
    'responderName', 'Earlier notes (authors not recorded)',
    'responderRole', 'LEGACY',
    'note', "resolutionNote",
    'status', 'LEGACY'
  )
)
WHERE "resolutionNote" IS NOT NULL
  AND btrim("resolutionNote") <> '';
