import { spawn } from 'node:child_process';
import { statfs } from 'node:fs/promises';
import codeRunner from '../services/lms-api/dist/modules/quiz/code-runner.service.js';

const { CODE_RUNTIME_IMAGES } = codeRunner;

function run(command, args) {
  return new Promise((resolve, reject) => {
    const process = spawn(command, args, { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
    let stdout = '';
    process.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    process.on('error', reject);
    process.on('close', (code) => code === 0 ? resolve(stdout.trim()) : reject(new Error(`${command} ${args[0]} exited with ${code}`)));
  });
}

try {
  const engine = await run('docker', ['info', '--format', '{{.OSType}}']);
  if (engine !== 'linux') throw new Error('Docker Desktop must use the WSL 2 Linux container engine. No Linux terminal is required.');
  const disk = await statfs(process.cwd());
  const freeGiB = Number(disk.bavail * disk.bsize) / 1024 ** 3;
  process.stdout.write(`Docker engine: ${engine}; free workspace disk: ${freeGiB.toFixed(1)} GiB\n`);
  if (freeGiB < 8) process.stdout.write('Warning: less than 8 GiB is free; 10 compiler images may not fit.\n');

  const images = [...new Set(Object.values(CODE_RUNTIME_IMAGES).filter((image) => image.includes('@sha256:')))];
  for (const image of images) {
    process.stdout.write(`Pulling ${image.split('@')[0]}...\n`);
    await run('docker', ['pull', image]);
  }
  for (const [name, context] of [['lms-code-node-ts:1', 'docker/code-runtime/node-ts'], ['lms-code-kotlin:1', 'docker/code-runtime/kotlin']]) {
    process.stdout.write(`Building ${name}...\n`);
    await run('docker', ['build', '--tag', name, context]);
  }
  process.stdout.write('All Code runtime images are ready. Run npm.cmd run smoke:code-worker.\n');
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
