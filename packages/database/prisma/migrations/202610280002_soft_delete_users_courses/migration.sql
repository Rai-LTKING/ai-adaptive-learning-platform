-- Soft delete for users and courses: deleting an account or a course no longer cascades into grades,
-- submissions and attempts. Rows keep their history and are hidden by `deleted_at IS NOT NULL`.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);
ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);

-- A course must be handed to another instructor before its instructor's account can be removed.
ALTER TABLE "courses" DROP CONSTRAINT IF EXISTS "courses_instructor_id_fkey";
ALTER TABLE "courses" ADD CONSTRAINT "courses_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

