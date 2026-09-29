import dotenv from 'dotenv';
import path from 'node:path';
import { prisma } from '../prisma';
import { claimCodeJob, failExpiredCodeJobs, processCodeJob } from '../modules/quiz/code-grading.worker.service';
import { dockerDaemonReady } from '../modules/quiz/code-runner.service';

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const MAX_CONCURRENT_JOBS = 2;
const active = new Set<Promise<void>>();
let stopping = false;

async function main(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;
  process.stdout.write('Code grading worker started.\n');
  let dockerUnavailable = false;
  while (!stopping) {
    if (!(await dockerDaemonReady())) {
      if (!dockerUnavailable) process.stderr.write('Docker Linux engine unavailable; Code jobs remain queued.\n');
      dockerUnavailable = true;
      await new Promise((resolve) => setTimeout(resolve, 5000));
      continue;
    }
    if (dockerUnavailable) process.stdout.write('Docker Linux engine ready; resuming Code jobs.\n');
    dockerUnavailable = false;
    await failExpiredCodeJobs();
    while (!stopping && active.size < MAX_CONCURRENT_JOBS) {
      const job = await claimCodeJob();
      if (!job) break;
      const running = processCodeJob(job).catch((error) => {
        process.stderr.write(`Code job ${job.id} failed: ${error instanceof Error ? error.name : 'UnknownError'}\n`);
      }).finally(() => { active.delete(running); });
      active.add(running);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  await Promise.allSettled(active);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { stopping = true; });
main().catch(async (error) => {
  process.stderr.write(`Code worker stopped: ${error instanceof Error ? error.name : 'UnknownError'}\n`);
  await prisma.$disconnect();
  process.exitCode = 1;
});
