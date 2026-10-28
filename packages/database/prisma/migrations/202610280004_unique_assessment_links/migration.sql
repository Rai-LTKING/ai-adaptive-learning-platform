-- Mỗi quiz / bài tập chỉ có đúng một cột điểm, mỗi khóa học chỉ có một nhóm COURSE_GROUP.
-- Prisma chưa biểu diễn được unique index một phần (WHERE ...), nên các index này chỉ nằm trong migration
-- (migrate diff không tính chúng là drift). Code ghi cột điểm dùng INSERT ... ON CONFLICT DO NOTHING
-- (modules/gradebook/assessment-link.ts) để hai request đồng thời không lỗi.

-- 1. Gộp cột điểm trùng của cùng một quiz: giữ cột tạo sớm nhất, chuyển điểm của sinh viên chưa có điểm ở cột giữ lại.
WITH ranked AS (
  SELECT id, FIRST_VALUE(id) OVER (PARTITION BY quiz_id ORDER BY created_at, id) AS keeper,
         ROW_NUMBER() OVER (PARTITION BY quiz_id ORDER BY created_at, id) AS rn
  FROM "assessments" WHERE quiz_id IS NOT NULL
)
UPDATE "grades" g SET assessment_id = r.keeper
FROM ranked r
WHERE g.assessment_id = r.id AND r.rn > 1
  AND NOT EXISTS (SELECT 1 FROM "grades" k WHERE k.assessment_id = r.keeper AND k.user_id = g.user_id);

DELETE FROM "assessments" a
USING (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY quiz_id ORDER BY created_at, id) AS rn
  FROM "assessments" WHERE quiz_id IS NOT NULL
) r
WHERE a.id = r.id AND r.rn > 1;

-- 2. Tương tự cho bài tập.
WITH ranked AS (
  SELECT id, FIRST_VALUE(id) OVER (PARTITION BY assignment_id ORDER BY created_at, id) AS keeper,
         ROW_NUMBER() OVER (PARTITION BY assignment_id ORDER BY created_at, id) AS rn
  FROM "assessments" WHERE assignment_id IS NOT NULL
)
UPDATE "grades" g SET assessment_id = r.keeper
FROM ranked r
WHERE g.assessment_id = r.id AND r.rn > 1
  AND NOT EXISTS (SELECT 1 FROM "grades" k WHERE k.assessment_id = r.keeper AND k.user_id = g.user_id);

DELETE FROM "assessments" a
USING (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY assignment_id ORDER BY created_at, id) AS rn
  FROM "assessments" WHERE assignment_id IS NOT NULL
) r
WHERE a.id = r.id AND r.rn > 1;

-- 3. Khóa học có nhiều nhóm COURSE_GROUP: giữ nhóm tạo sớm nhất, các nhóm thừa chuyển thành nhóm tự học (giữ dữ liệu).
UPDATE "workspaces" w SET workspace_type = 'STUDY_POD'
FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY course_id ORDER BY created_at, id) AS rn
  FROM "workspaces" WHERE workspace_type = 'COURSE_GROUP' AND course_id IS NOT NULL
) r
WHERE w.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX "assessments_quiz_id_unique" ON "assessments"("quiz_id") WHERE "quiz_id" IS NOT NULL;
CREATE UNIQUE INDEX "assessments_assignment_id_unique" ON "assessments"("assignment_id") WHERE "assignment_id" IS NOT NULL;
CREATE UNIQUE INDEX "workspaces_course_group_unique" ON "workspaces"("course_id") WHERE "workspace_type" = 'COURSE_GROUP' AND "course_id" IS NOT NULL;
