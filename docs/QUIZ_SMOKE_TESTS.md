# Quiz infrastructure smoke tests

Run these checks after configuring `.env` and applying Prisma migrations:

```bash
npm run smoke:postgres
npm run smoke:cloudinary
```

`smoke:postgres` verifies the database connection and the quiz version/template
tables. `smoke:cloudinary` uploads a 1x1 image under `smoke-tests` and removes it
after verification. Neither script prints credentials.

To run both checks in order:

```bash
npm run smoke:quiz-infra
```

On Windows, keep Docker Desktop running with its WSL 2 Linux-container engine.
All commands below run in PowerShell; no Linux terminal is needed:

```powershell
npm.cmd run setup:code-worker
npm.cmd run db:generate
npx.cmd prisma migrate deploy --schema=packages/database/prisma/schema.prisma
npm.cmd run dev:code-worker
```

Run the worker in a separate PowerShell terminal from the API and web app. It
has no public port. The setup command pulls pinned toolchains for all 10
languages and builds the TypeScript and Kotlin images; it does not prune or
delete existing Docker images. Check Docker execution with
`npm.cmd run smoke:code-worker` (10 languages).

For the full database flow, use **only a disposable database whose name ends
in `_test`**, with migrations already applied:

The current historical migration chain does not bootstrap an empty database
(the first quiz migration expects the existing `QuestionType` enum). For a new,
throwaway `_test` database only, initialize its schema with
`npx.cmd prisma db push --schema=packages/database/prisma/schema.prisma --skip-generate`
before running the smoke script. Never use `db push` for a shared or production
database; those must receive reviewed migrations.

```powershell
$env:DATABASE_URL = 'postgresql://.../lms_code_worker_test'
npm.cmd run smoke:code-flow
Remove-Item Env:DATABASE_URL
```

The flow smoke creates and removes its own test fixture. Never point it at a
shared or production database. If Docker is unavailable, submissions stay
queued. Once retry attempts are exhausted, an instructor can retry a `FAILED`
attempt from the grading screen; the student must not resubmit. Compilation
and wrong output earn a test-case score, while Docker infrastructure errors
are retried and never treated as an incorrect answer.

## Quiz delivery and result visibility

After applying the latest Prisma migration, create a draft quiz with 10 questions.
In step 1, set 5 questions per attempt and enable question-order shuffle. Publish,
then start two separate student attempts: each must contain exactly 5 distinct
questions. Reload an active attempt and verify that the same five IDs and order
return. The attempt score must be divided by the points of those five questions,
not the ten-question pool.

Check each result mode with a submitted quiz and the student gradebook:

- **Full review:** score and question-by-question feedback are available.
- **Score only:** score is visible, but answer keys and review are not.
- **After due date:** score remains `??` before the deadline and appears afterward.
- **Hidden:** score remains `??` until the instructor opens the published quiz
  editor and clicks **Công bố điểm cho sinh viên**. Release reveals the score,
  not the answer key. Instructor grading views retain the real score throughout.

For a Code question with several test cases, check that test results retain
their original CSV order, even though the worker now executes at most two
isolated test containers at once. Students see a generic processing message
and no per-Code job diagnostics; instructors still see retry details.

## Reuse a complete XML quiz from the library

First run the automated API/Cloudinary copy check against a disposable database
whose name ends in `_test` (never a shared or production database):

```powershell
$env:DATABASE_URL = 'postgresql://.../lms_quiz_feature_test'
node scripts/smoke-template-copy.mjs
Remove-Item Env:DATABASE_URL
```

Run `npm.cmd run build --workspace=services/lms-api` first. The script creates
and deletes its own two instructors, courses, template, quiz drafts and XML asset.
It verifies that `PRIVATE` is owner-only even with a previously issued link,
`RESTRICTED` requires a valid link (direct account grants are insufficient),
and `PUBLIC` appears in another instructor's library.

With an instructor account and at least two owned courses, open
`/instructor/quiz-library`. Each active card should show only **Dùng đề** and
**Chi tiết · XML**; XML download, link sharing and deletion live in the detail
dialog. Click **Dùng đề** and verify that no course is preselected. Select a
course, continue, and verify that the new-quiz builder opens at step 1 with
the copied questions and settings, still in `DRAFT` status. The original
template and any existing quiz must remain unchanged. Repeat into the same
course: the title should become `Tên đề (2)`, then `Tên đề (3)` in step 1.
The first copy should keep the original template title. Verify a different
course can use the original title. Check the dialog at desktop and narrow
mobile widths, including the no-course and API-error states.

For visibility, set a template to **Theo link** and open its share URL in a
different instructor account: it should appear and be usable. Without that URL,
it must not appear in either **Khám phá** or **Được chia sẻ**. Switch the template
to **Riêng tư** while keeping the old URL; reloading it must show an access
error, and XML download/copy must also fail. **Công khai** should appear in the
other account's library without a URL. Only **Theo link** offers the link button.
