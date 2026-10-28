# Database migrations

Schema changes go through SQL migrations in `packages/database/prisma/migrations`. Do not use `db push` for schema changes any more.

## Migration chain

| Migration | What it does |
|---|---|
| `0_init` | Baseline: the schema as it was before the first tracked migration (`202609220001_quiz_redesign`). |
| `202609220001` … `202610270001` | Earlier tracked migrations (quiz redesign, versions, delivery, code grading, integrity, video progress, submission edits, hot-path indexes). |
| `202610280001_user_token_version` | `users.token_version` for revoking sessions. Idempotent (`IF NOT EXISTS`). |
| `202610280002_soft_delete_users_courses` | `users.deleted_at`, `courses.deleted_at`; the course → instructor foreign key becomes `ON DELETE RESTRICT`. Idempotent. |
| `202610280003_sync_db_push_changes` | Catch-up: everything that had been applied with `db push` but had no migration. |
| `202610280004_unique_assessment_links` | Partial unique indexes: one gradebook column per quiz and per assignment, one `COURSE_GROUP` workspace per course. Before creating them it merges duplicates: keeps the oldest column (moving grades of students who have none on it) and turns extra course groups into `STUDY_POD` so no messages or tasks are lost. |

`migrate deploy` on an empty database builds the full schema. `npm run db:drift` checks that `schema.prisma` and the migrations match, using its own shadow database (`lms_db_shadow`).

## Commands for an existing database (`lms_db`)

These commands have **not** been run against `lms_db`. Run them yourself after a backup.

```bash
# 0. Back up first
pg_dump "$DATABASE_URL" > lms_db_backup_$(date +%Y%m%d).sql

# 1. See what Prisma thinks is applied
npx prisma migrate status --schema=packages/database/prisma/schema.prisma

# 2. Mark the baseline and the catch-up as applied (lms_db already has these tables/columns from db push)
npx prisma migrate resolve --applied 0_init --schema=packages/database/prisma/schema.prisma
npx prisma migrate resolve --applied 202610280003_sync_db_push_changes --schema=packages/database/prisma/schema.prisma

# 3. Any older migration that `migrate status` still lists as not applied, but whose changes are already in
#    lms_db (because of db push), is marked the same way, for example:
#    npx prisma migrate resolve --applied 202609220001_quiz_redesign --schema=packages/database/prisma/schema.prisma

# 4. Apply the new migrations (token_version, soft delete, unique gradebook links)
#    Optional preview of what 202610280004 will merge:
#    SELECT quiz_id, count(*) FROM assessments WHERE quiz_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1;
#    SELECT assignment_id, count(*) FROM assessments WHERE assignment_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1;
#    SELECT course_id, count(*) FROM workspaces WHERE workspace_type = 'COURSE_GROUP' GROUP BY 1 HAVING count(*) > 1;
npm run db:migrate:deploy

# 5. Check
npx prisma migrate status --schema=packages/database/prisma/schema.prisma
npm run db:drift
```

If step 4 stops on a migration whose objects already exist, mark that one `--applied` too and run step 4 again.

## Adding a schema change

1. Edit `schema.prisma`.
2. Generate the SQL: `npx prisma migrate diff --from-migrations packages/database/prisma/migrations --to-schema-datamodel packages/database/prisma/schema.prisma --shadow-database-url <shadow url> --script > packages/database/prisma/migrations/<timestamp>_<name>/migration.sql`.
3. Prefer `IF NOT EXISTS` so the migration is safe to re-run.
   Partial indexes (`CREATE UNIQUE INDEX ... WHERE ...`) cannot be written in `schema.prisma`; put them only in the migration SQL. `migrate diff` ignores them, so they do not count as drift.
4. `npm run db:drift` must print no drift before committing.
