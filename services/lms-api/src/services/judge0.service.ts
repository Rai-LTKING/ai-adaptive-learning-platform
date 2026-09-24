import { gradeCodeTestResults, GradeResult } from '../modules/quiz/grading.service';
import { MAX_CODE_TEST_CASES } from '@khoaluanlms/quiz-domain';

const LANGUAGE_IDS: Record<string, number> = {
  javascript: 63,
  typescript: 74,
  python: 71,
  java: 62,
  c: 50,
  cpp: 54,
  csharp: 51,
  go: 60,
  rust: 73,
  kotlin: 78,
};

export interface CodeTestCase {
  stdin?: string;
  expectedOutput: string;
  weight?: number;
  hidden?: boolean;
}

export class Judge0Service {
  static languageId(language: string): number {
    const id = LANGUAGE_IDS[language.toLowerCase()];
    if (!id) throw new Error(`Unsupported Judge0 language: ${language}.`);
    return id;
  }

  static async grade(sourceCode: string, language: string, tests: CodeTestCase[], points: number): Promise<GradeResult> {
    const baseUrl = process.env.JUDGE0_URL;
    if (!baseUrl) throw new Error('LMS API chưa cấu hình JUDGE0_URL. Bài làm đã được lưu và có thể chấm lại sau.');
    if (!tests.length) throw new Error('Code question has no test cases.');
    if (tests.length > MAX_CODE_TEST_CASES) throw new Error(`Code questions support at most ${MAX_CODE_TEST_CASES} Judge0 test cases.`);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (process.env.JUDGE0_API_KEY) headers['X-RapidAPI-Key'] = process.env.JUDGE0_API_KEY;
    if (process.env.JUDGE0_API_HOST) headers['X-RapidAPI-Host'] = process.env.JUDGE0_API_HOST;

    const timeoutMs = Number(process.env.JUDGE0_REQUEST_TIMEOUT_MS || 30000);
    const deadline = Date.now() + timeoutMs;
    const request = (url: string, init?: RequestInit) => fetch(url, {
      ...init,
      headers: { ...headers, ...(init?.headers || {}) },
      signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
    });
    const root = baseUrl.replace(/\/$/, '');
    const response = await request(`${root}/submissions/batch?base64_encoded=true`, {
      method: 'POST',
      body: JSON.stringify({ submissions: tests.map((test) => ({
        language_id: this.languageId(language),
        source_code: Buffer.from(sourceCode).toString('base64'),
        stdin: Buffer.from(test.stdin || '').toString('base64'),
        expected_output: Buffer.from(test.expectedOutput).toString('base64'),
        cpu_time_limit: Number(process.env.JUDGE0_CPU_LIMIT_SECONDS || 3),
        memory_limit: Number(process.env.JUDGE0_MEMORY_LIMIT_KB || 128000),
        enable_network: false,
      })) }),
    });
    if (!response.ok) throw new Error(`Judge0 request failed (${response.status}).`);
    const created: any = await response.json();
    if (!Array.isArray(created) || created.length !== tests.length) throw new Error('Judge0 returned an invalid batch creation response.');
    const tokens = created.map((submission: any) => submission.token);
    if (tokens.some((token: unknown) => typeof token !== 'string')) throw new Error('Judge0 rejected one or more test cases.');

    let submissions: any[] = [];
    while (Date.now() < deadline) {
      const resultResponse = await request(`${root}/submissions/batch?tokens=${encodeURIComponent(tokens.join(','))}&base64_encoded=true&fields=token,status_id,status,message`);
      if (!resultResponse.ok) throw new Error(`Judge0 result request failed (${resultResponse.status}).`);
      const body: any = await resultResponse.json();
      const received = Array.isArray(body) ? body : body.submissions;
      if (!Array.isArray(received) || received.length !== tokens.length) throw new Error('Judge0 returned an invalid batch result.');
      const byToken = new Map(received.map((submission: any) => [submission.token, submission]));
      submissions = tokens.map((token: string, index: number) => byToken.get(token) || received[index]);
      const statusId = (submission: any) => Number(submission.status_id ?? submission.status?.id ?? 0);
      if (submissions.every((submission) => statusId(submission) > 2)) break;
      await new Promise((resolve) => setTimeout(resolve, Number(process.env.JUDGE0_POLL_INTERVAL_MS || 250)));
    }
    if (!submissions.length || submissions.some((submission) => Number(submission.status_id ?? submission.status?.id ?? 0) <= 2)) {
      throw new Error('Judge0 grading timed out before all test cases completed.');
    }
    if (submissions.some((submission) => Number(submission.status_id ?? submission.status?.id) === 13)) {
      const messages = submissions.map((submission) => {
        if (typeof submission.message !== 'string') return '';
        try { return Buffer.from(submission.message, 'base64').toString('utf8'); } catch { return ''; }
      });
      if (messages.some((message) => /\/box\//.test(message))) {
        throw new Error('Judge0 sandbox không khả dụng (/box). Kiểm tra host Linux và cgroup, sau đó chạy smoke:judge0.');
      }
      throw new Error('Judge0 gặp lỗi nội bộ khi chạy test case. Kiểm tra dịch vụ và thử chấm lại.');
    }
    return gradeCodeTestResults(points, submissions.map((submission: any, index: number) => ({
      passed: Number(submission.status_id ?? submission.status?.id) === 3,
      weight: tests[index].weight,
    })));
  }
}
