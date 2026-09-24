import dotenv from 'dotenv';

dotenv.config({ path: 'services/lms-api/.env' });
dotenv.config();
if (!process.env.JUDGE0_URL) {
  throw new Error('JUDGE0_URL is missing from LMS API configuration. Set it to a working Judge0 endpoint before accepting Code submissions.');
}
const baseUrl = process.env.JUDGE0_URL.replace(/\/$/, '');
const headers = { 'Content-Type': 'application/json' };
if (process.env.JUDGE0_API_KEY) headers['X-RapidAPI-Key'] = process.env.JUDGE0_API_KEY;
if (process.env.JUDGE0_API_HOST) headers['X-RapidAPI-Host'] = process.env.JUDGE0_API_HOST;
const encode = (value) => Buffer.from(value, 'utf8').toString('base64');
const decode = (value) => value ? Buffer.from(value, 'base64').toString('utf8') : '';

async function request(path, init) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { ...headers, ...(init?.headers || {}) },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Judge0 ${path} returned HTTP ${response.status}.`);
  return response.json();
}

const languages = await request('/languages/');
if (!Array.isArray(languages) || !languages.some((language) => language.id === 71)) {
  throw new Error('Judge0 Python language 71 is not available.');
}

const createdBody = await request('/submissions/batch?base64_encoded=true', {
  method: 'POST',
  body: JSON.stringify({ submissions: [{
    language_id: 71,
    source_code: encode('print(input())'),
    stdin: encode('judge0-smoke'),
    expected_output: encode('judge0-smoke'),
    cpu_time_limit: 3,
    memory_limit: 128000,
    enable_network: false,
  }] }),
});
const created = Array.isArray(createdBody) ? createdBody : createdBody.submissions;
const token = created?.[0]?.token;
if (!token) throw new Error('Judge0 did not return a submission token.');

const deadline = Date.now() + 45_000;
let submission;
while (Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  const body = await request(`/submissions/batch?tokens=${encodeURIComponent(token)}&base64_encoded=true&fields=token,status_id,status,stdout,stderr,compile_output,message`);
  const submissions = Array.isArray(body) ? body : body.submissions;
  submission = submissions?.[0];
  if (Number(submission?.status_id) > 2) break;
}

if (Number(submission?.status_id) !== 3) {
  const message = decode(submission?.message) || decode(submission?.stderr) || decode(submission?.compile_output);
  if (Number(submission?.status_id) === 13 && /\/box\//.test(message)) {
    throw new Error('Judge0 sandbox is unavailable. The /box error usually means the host uses an incompatible cgroup/isolate setup; run Judge0 CE 1.13.1 on a supported Linux host (Ubuntu 22.04 with cgroup v1), not Docker Desktop on Windows.');
  }
  throw new Error(`Judge0 execution failed: ${submission?.status?.description || 'timeout'}${message ? ` - ${message}` : ''}`);
}
const output = decode(submission.stdout).trim();
if (output !== 'judge0-smoke') throw new Error(`Judge0 returned unexpected output: ${output}`);
console.log(`Judge0 smoke test passed (${languages.length} languages, Python status Accepted).`);
