import { gradeCodeTestResults, GradeResult } from '../modules/quiz/grading.service';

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
    if (!baseUrl) throw new Error('JUDGE0_URL is not configured.');
    if (!tests.length) throw new Error('Code question has no test cases.');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (process.env.JUDGE0_API_KEY) headers['X-RapidAPI-Key'] = process.env.JUDGE0_API_KEY;
    if (process.env.JUDGE0_API_HOST) headers['X-RapidAPI-Host'] = process.env.JUDGE0_API_HOST;

    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/submissions/batch?base64_encoded=true&wait=true`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ submissions: tests.map((test) => ({
        language_id: this.languageId(language),
        source_code: Buffer.from(sourceCode).toString('base64'),
        stdin: Buffer.from(test.stdin || '').toString('base64'),
        expected_output: Buffer.from(test.expectedOutput).toString('base64'),
        cpu_time_limit: Number(process.env.JUDGE0_CPU_LIMIT_SECONDS || 3),
        memory_limit: Number(process.env.JUDGE0_MEMORY_LIMIT_KB || 128000),
        enable_network: false,
      })) }),
      signal: AbortSignal.timeout(Number(process.env.JUDGE0_REQUEST_TIMEOUT_MS || 30000)),
    });
    if (!response.ok) throw new Error(`Judge0 request failed (${response.status}).`);
    const body: any = await response.json();
    const submissions = Array.isArray(body) ? body : body.submissions;
    if (!Array.isArray(submissions) || submissions.length !== tests.length) throw new Error('Judge0 returned an invalid batch response.');
    return gradeCodeTestResults(points, submissions.map((submission: any, index: number) => ({
      passed: submission.status?.id === 3,
      weight: tests[index].weight,
    })));
  }
}

