import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CODE_LANGUAGES, CodeJobSnapshot, CodeLanguage, MAX_CODE_TEST_OUTPUT_BYTES, normalizeCodeOutput } from '@khoaluanlms/quiz-domain';
import { mapLimited } from './limited-map';

const COMPILE_TIMEOUT_MS = 90000;
const RUN_TIMEOUT_MS = 10000;
const MAX_DIAGNOSTIC_BYTES = 64 * 1024;

export class CodeRunnerInfrastructureError extends Error {
  constructor(message: string) { super(message); this.name = 'CodeRunnerInfrastructureError'; }
}

export interface CodeTestOutcome { passed: boolean; reason: 'PASSED' | 'WRONG_ANSWER' | 'RUNTIME_ERROR' | 'TIMEOUT' | 'OUTPUT_LIMIT'; weight: number; hidden: boolean }
export interface CodeRunResult { compileError?: string; tests: CodeTestOutcome[] }

export const CODE_RUNTIME_IMAGES: Record<CodeLanguage, string> = {
  javascript: 'node:22.16.0-bookworm-slim@sha256:1471ea646673136b8308550ac14b36d847ffb21c24bc31828279e443c924e488',
  typescript: 'lms-code-node-ts:1',
  python: 'python:3.12.11-slim-bookworm@sha256:c00fc7b44d844b6da22861ec24af43968a5200eac4ec607b4725d585165d6b49',
  java: 'eclipse-temurin:21.0.8_9-jdk-jammy@sha256:7db733aadd907ea0a5168163d1f0df57e2f611cfa879836878e0872d4e6476dc',
  c: 'gcc:14.2.0-bookworm@sha256:82549aa8f90ada3236a8be70c74543132a76662ef33f0c3271ed802b81584a82',
  cpp: 'gcc:14.2.0-bookworm@sha256:82549aa8f90ada3236a8be70c74543132a76662ef33f0c3271ed802b81584a82',
  csharp: 'mcr.microsoft.com/dotnet/sdk:8.0.413@sha256:7ee1e9ce0a14970f1db25af6c2c095c6d24475fc33ba3124a5e55b4879694e57',
  go: 'golang:1.23.12-bookworm@sha256:e87b2a5f6df2dff71ea330d55d54f4979eb380ae58a7e3aabc9d53121243e689',
  rust: 'rust:1.88.0-slim-bookworm@sha256:a6cab604fa016ac022e78c24038497eb7617ab59150ca4c3dd2ede0fbd514d4b',
  kotlin: 'lms-code-kotlin:1',
};

interface LanguagePlan { filename: string; compile?: string[]; execute: string[]; extraFiles?: Record<string, string>; env?: Record<string, string> }

export function languagePlan(language: CodeLanguage): LanguagePlan {
  const plans: Record<CodeLanguage, LanguagePlan> = {
    javascript: { filename: 'main.js', execute: ['node', '/workspace/main.js'] },
    typescript: { filename: 'main.ts', compile: ['esbuild', '/workspace/main.ts', '--platform=node', '--format=cjs', '--outfile=/workspace/out/main.js'], execute: ['node', '/workspace/out/main.js'] },
    python: { filename: 'main.py', execute: ['python', '-I', '-B', '/workspace/main.py'] },
    java: { filename: 'Main.java', compile: ['javac', '-encoding', 'UTF-8', '-d', '/workspace/out', '/workspace/Main.java'], execute: ['java', '-Xmx768m', '-cp', '/workspace/out', 'Main'] },
    c: { filename: 'main.c', compile: ['gcc', '-O2', '-o', '/workspace/out/main', '/workspace/main.c'], execute: ['/workspace/out/main'] },
    cpp: { filename: 'main.cpp', compile: ['g++', '-std=c++17', '-O2', '-o', '/workspace/out/main', '/workspace/main.cpp'], execute: ['/workspace/out/main'] },
    csharp: { filename: 'Program.cs', compile: ['dotnet', 'build', '/workspace/CodeSubmission.csproj', '-c', 'Release', '-o', '/workspace/out', '--nologo'], execute: ['dotnet', '/workspace/out/CodeSubmission.dll'], extraFiles: { 'CodeSubmission.csproj': '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><EnableDefaultCompileItems>false</EnableDefaultCompileItems><Nullable>disable</Nullable></PropertyGroup><ItemGroup><Compile Include="Program.cs" /></ItemGroup></Project>' }, env: { DOTNET_CLI_HOME: '/tmp', DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1' } },
    go: { filename: 'main.go', compile: ['go', 'build', '-o', '/workspace/out/main', '/workspace/main.go'], execute: ['/workspace/out/main'], env: { GOPROXY: 'off', GOSUMDB: 'off', GOTOOLCHAIN: 'local', GOCACHE: '/tmp/go-cache', GOMAXPROCS: '2', GOFLAGS: '-p=1' } },
    rust: { filename: 'main.rs', compile: ['rustc', '-O', '-o', '/workspace/out/main', '/workspace/main.rs'], execute: ['/workspace/out/main'] },
    kotlin: { filename: 'Main.kt', compile: ['kotlinc', '/workspace/Main.kt', '-include-runtime', '-d', '/workspace/out/main.jar'], execute: ['java', '-Xmx768m', '-jar', '/workspace/out/main.jar'] },
  };
  return plans[language];
}

export function sandboxArgs(input: { name: string; image: string; workspace: string; writable: boolean; memoryMb: number; jobId: string; env?: Record<string, string>; command: string[] }): string[] {
  return [
    'run', '--rm', '--pull=never', '--init', '--interactive', '--name', input.name,
    '--label', 'lms.code-grading=1', '--label', `lms.code-job=${input.jobId}`,
    '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
    input.writable ? '--pids-limit=128' : '--pids-limit=64', '--cpus=1', '--memory', `${input.memoryMb}m`, '--memory-swap', `${input.memoryMb}m`,
    '--tmpfs', '/tmp:rw,nosuid,nodev,size=512m', '--user', '10001:10001',
    '--mount', `type=bind,source=${input.workspace},target=/workspace${input.writable ? '' : ',readonly'}`,
    '--workdir', '/workspace', '--env', 'HOME=/tmp', '--env', 'TMPDIR=/tmp',
    ...Object.entries(input.env || {}).flatMap(([key, value]) => ['--env', `${key}=${value}`]),
    input.image, ...input.command,
  ];
}

interface ProcessResult { exitCode: number; stdout: string; stderr: string; timedOut: boolean; outputLimited: boolean }

export function dockerDaemonReady(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn('docker', ['info', '--format', '{{.OSType}}'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let output = '';
    const timer = setTimeout(() => { child.kill(); }, 5000);
    child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString('utf8'); });
    child.on('error', () => { clearTimeout(timer); resolve(false); });
    child.on('close', (code) => { clearTimeout(timer); resolve(code === 0 && output.trim() === 'linux'); });
  });
}

function runDocker(args: string[], name: string, stdin: string, timeoutMs: number, maxStdoutBytes: number): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let timedOut = false;
    let outputLimited = false;
    let stopping = false;
    let cleanup: Promise<void> | null = null;
    const stopContainer = () => {
      if (stopping) return;
      stopping = true;
      cleanup = new Promise((done) => {
        const remove = spawn('docker', ['rm', '-f', name], { windowsHide: true, stdio: 'ignore' });
        const limit = setTimeout(() => { remove.kill(); done(); }, 5000);
        remove.on('error', () => { clearTimeout(limit); done(); });
        remove.on('close', () => { clearTimeout(limit); done(); });
      });
      child.kill();
    };
    const timer = setTimeout(() => { timedOut = true; stopContainer(); }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes <= maxStdoutBytes) stdout.push(chunk);
      else { outputLimited = true; stopContainer(); }
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= MAX_DIAGNOSTIC_BYTES) stderr.push(chunk);
      else { outputLimited = true; stopContainer(); }
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(stdin);
    child.on('error', (error) => { clearTimeout(timer); reject(new CodeRunnerInfrastructureError(`Không thể khởi động Docker: ${error.message}`)); });
    child.on('close', async (exitCode) => {
      clearTimeout(timer);
      if (cleanup) await cleanup;
      const result = { exitCode: exitCode ?? 125, stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8'), timedOut, outputLimited };
      if (!timedOut && !outputLimited && result.exitCode === 125) reject(new CodeRunnerInfrastructureError(`Docker không thể tạo container chấm Code: ${result.stderr.slice(0, 1000)}`));
      else resolve(result);
    });
  });
}

export async function runCodeJob(snapshot: CodeJobSnapshot, jobId: string): Promise<CodeRunResult> {
  const plan = languagePlan(snapshot.language);
  const image = CODE_RUNTIME_IMAGES[snapshot.language];
  const workspace = await mkdtemp(join(tmpdir(), 'lms-code-'));
  try {
    await mkdir(join(workspace, 'out'));
    await writeFile(join(workspace, plan.filename), snapshot.code, { encoding: 'utf8', mode: 0o600 });
    for (const [filename, content] of Object.entries(plan.extraFiles || {})) await writeFile(join(workspace, filename), content, { encoding: 'utf8', mode: 0o600 });
    if (plan.compile) {
      const name = `lms-code-${randomUUID()}`;
      const compile = await runDocker(sandboxArgs({ name, image, workspace, writable: true, memoryMb: 2048, jobId, env: plan.env, command: plan.compile }), name, '', COMPILE_TIMEOUT_MS, MAX_DIAGNOSTIC_BYTES);
      if (compile.exitCode !== 0 || compile.timedOut || compile.outputLimited) {
        return { compileError: compile.timedOut ? 'Biên dịch quá thời gian.' : compile.outputLimited ? 'Thông báo biên dịch quá dài.' : compile.stderr.slice(0, 4000), tests: snapshot.testCases.map((test) => ({ passed: false, reason: 'RUNTIME_ERROR', weight: test.weight, hidden: test.hidden })) };
      }
    }
    const tests = await mapLimited(snapshot.testCases, 2, async (testCase): Promise<CodeTestOutcome> => {
      const name = `lms-code-${randomUUID()}`;
      const run = await runDocker(sandboxArgs({ name, image, workspace, writable: false, memoryMb: Math.ceil(snapshot.memoryLimitKb / 1024), jobId, env: plan.env, command: plan.execute }), name, testCase.stdin, Math.min(RUN_TIMEOUT_MS, snapshot.cpuLimitSeconds * 2000), MAX_CODE_TEST_OUTPUT_BYTES);
      const reason: CodeTestOutcome['reason'] = run.timedOut ? 'TIMEOUT' : run.outputLimited ? 'OUTPUT_LIMIT' : run.exitCode !== 0 ? 'RUNTIME_ERROR' : normalizeCodeOutput(run.stdout) === normalizeCodeOutput(testCase.expectedOutput) ? 'PASSED' : 'WRONG_ANSWER';
      return { passed: reason === 'PASSED', reason, weight: testCase.weight, hidden: testCase.hidden };
    });
    return { tests };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

if (CODE_LANGUAGES.some((language) => !CODE_RUNTIME_IMAGES[language])) throw new Error('Missing Code runtime image.');
