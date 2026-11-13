-- Attendance for online class sessions: a log row now points at the calendar event (CLASS_SESSION) the student
-- joined. `class_id` (Virtual_Classes, never used by the app) becomes optional. Idempotent.
ALTER TABLE "attendance_logs" ADD COLUMN IF NOT EXISTS "event_id" TEXT;
ALTER TABLE "attendance_logs" ALTER COLUMN "class_id" DROP NOT NULL;

ALTER TABLE "attendance_logs" DROP CONSTRAINT IF EXISTS "attendance_logs_event_id_fkey";
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "calendar_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "attendance_logs_event_id_user_id_idx" ON "attendance_logs"("event_id", "user_id");
