import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required for the PostgreSQL smoke test.');
}

const prisma = new PrismaClient();

try {
  const [health] = await prisma.$queryRaw`
    SELECT
      1 AS "connected",
      to_regclass('public.quiz_versions')::text AS "quizVersionsTable",
      to_regclass('public.shared_quiz_templates')::text AS "quizTemplatesTable"
  `;

  if (Number(health?.connected) !== 1) throw new Error('PostgreSQL health query failed.');
  if (!health?.quizVersionsTable || !health?.quizTemplatesTable) {
    throw new Error('Quiz migrations are not fully applied. Run Prisma migrate deploy first.');
  }

  console.log('PostgreSQL smoke test passed (connection and quiz migration tables verified).');
} finally {
  await prisma.$disconnect();
}
