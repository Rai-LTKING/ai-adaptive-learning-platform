ALTER TABLE "assignment_submissions" ADD COLUMN "first_submitted_at" TIMESTAMP(3);
ALTER TABLE "assignment_submissions" ADD COLUMN "last_edited_at" TIMESTAMP(3);
ALTER TABLE "assignment_submissions" ADD COLUMN "edit_count" INTEGER NOT NULL DEFAULT 0;

-- Bài đã nộp trước khi có tính năng: coi lần nộp hiện tại là lần nộp đầu.
UPDATE "assignment_submissions"
SET "first_submitted_at" = "submitted_at"
WHERE "first_submitted_at" IS NULL AND ("content" IS NOT NULL OR "file_url" IS NOT NULL);
