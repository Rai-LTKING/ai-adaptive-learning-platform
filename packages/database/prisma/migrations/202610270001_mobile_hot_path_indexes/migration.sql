-- Indexes for the queries the mobile app and the dashboards run most often (course catalog and
-- instructor lists, lessons/materials/quizzes per course, roster and progress counts, calendar deadlines,
-- transcripts, conversation lists and the admin user list). Postgres does not index foreign keys on its own,
-- so these lookups were sequential scans. Additive only: no data changes; IF NOT EXISTS keeps it safe to
-- re-run on databases that were created with `db push`. Roll back by dropping the indexes listed below.
CREATE INDEX IF NOT EXISTS "courses_instructor_id_created_at_idx" ON "courses"("instructor_id", "created_at");
CREATE INDEX IF NOT EXISTS "courses_status_is_private_created_at_idx" ON "courses"("status", "is_private", "created_at");
CREATE INDEX IF NOT EXISTS "lessons_course_id_order_index_idx" ON "lessons"("course_id", "order_index");
CREATE INDEX IF NOT EXISTS "course_materials_course_id_idx" ON "course_materials"("course_id");
CREATE INDEX IF NOT EXISTS "course_materials_lesson_id_idx" ON "course_materials"("lesson_id");
CREATE INDEX IF NOT EXISTS "quizzes_course_id_status_idx" ON "quizzes"("course_id", "status");
CREATE INDEX IF NOT EXISTS "quizzes_lesson_id_idx" ON "quizzes"("lesson_id");
CREATE INDEX IF NOT EXISTS "enrollments_course_id_status_idx" ON "enrollments"("course_id", "status");
CREATE INDEX IF NOT EXISTS "lesson_completions_lesson_id_idx" ON "lesson_completions"("lesson_id");
CREATE INDEX IF NOT EXISTS "assignments_course_id_due_date_idx" ON "assignments"("course_id", "due_date");
CREATE INDEX IF NOT EXISTS "assignment_submissions_user_id_idx" ON "assignment_submissions"("user_id");
CREATE INDEX IF NOT EXISTS "assessments_course_id_idx" ON "assessments"("course_id");
CREATE INDEX IF NOT EXISTS "assessments_quiz_id_idx" ON "assessments"("quiz_id");
CREATE INDEX IF NOT EXISTS "grades_user_id_idx" ON "grades"("user_id");
CREATE INDEX IF NOT EXISTS "direct_conversation_members_user_id_is_hidden_status_idx" ON "direct_conversation_members"("user_id", "is_hidden", "status");
CREATE INDEX IF NOT EXISTS "users_role_created_at_idx" ON "users"("role", "created_at");
