import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { CODE_LANGUAGES } = require('../packages/quiz-domain/dist/index.js');
const { runCodeJob } = require('../services/lms-api/dist/modules/quiz/code-runner.service.js');

const programs = {
  javascript: "process.stdout.write(require('fs').readFileSync(0, 'utf8').trim())",
  typescript: "process.stdout.write(require('fs').readFileSync(0, 'utf8').trim())",
  python: 'print(input())',
  java: 'import java.util.Scanner; public class Main { public static void main(String[] args) { Scanner s = new Scanner(System.in); System.out.print(s.nextLine()); } }',
  c: '#include <stdio.h>\nint main(void) { char s[100]; if (fgets(s, sizeof s, stdin)) printf("%s", s); return 0; }',
  cpp: '#include <iostream>\n#include <string>\nint main() { std::string s; std::getline(std::cin, s); std::cout << s; }',
  csharp: 'using System; class Program { static void Main() { Console.Write(Console.ReadLine()); } }',
  go: 'package main\nimport ("bufio"; "fmt"; "os")\nfunc main() { s, _ := bufio.NewReader(os.Stdin).ReadString(10); fmt.Print(s) }',
  rust: 'use std::io::{self, Read}; fn main() { let mut s = String::new(); io::stdin().read_to_string(&mut s).unwrap(); print!("{}", s); }',
  kotlin: 'fun main() { print(readLine() ?: "") }',
};

const selected = process.argv[2] ? [process.argv[2]] : CODE_LANGUAGES;
for (const language of selected) {
  if (!CODE_LANGUAGES.includes(language)) throw new Error(`Unsupported smoke language: ${language}`);
  const result = await runCodeJob({
    questionId: '00000000-0000-4000-8000-000000000001', points: 1,
    language, code: programs[language], cpuLimitSeconds: 3, memoryLimitKb: 1048576,
    testCases: [
      { stdin: 'HELLO\n', expectedOutput: 'HELLO', weight: 1, hidden: true },
      { stdin: 'WORLD\n', expectedOutput: 'WRONG', weight: 1, hidden: false },
    ],
  }, `smoke-${language}`);
  const passed = !result.compileError && result.tests.length === 2 && result.tests[0].passed && !result.tests[1].passed;
  process.stdout.write(`${language}: ${passed ? 'PASS' : `FAIL ${result.compileError || JSON.stringify(result.tests)}`}\n`);
  if (!passed) process.exitCode = 1;
}

if (!process.argv[2]) {
  const base = { questionId: '00000000-0000-4000-8000-000000000001', points: 1, language: 'python', cpuLimitSeconds: 1, memoryLimitKb: 1048576, testCases: [{ stdin: '', expectedOutput: 'OK', weight: 1, hidden: true }] };
  const syntax = await runCodeJob({ ...base, code: 'if:' }, 'smoke-syntax');
  const timed = await runCodeJob({ ...base, code: 'while True: pass' }, 'smoke-timeout');
  const oversized = await runCodeJob({ ...base, code: "print('A' * 300000)" }, 'smoke-output');
  const checks = [
    ['compile error', Boolean(syntax.compileError) || syntax.tests[0]?.reason === 'RUNTIME_ERROR'],
    ['timeout', timed.tests[0]?.reason === 'TIMEOUT'],
    ['output limit', oversized.tests[0]?.reason === 'OUTPUT_LIMIT'],
  ];
  for (const [label, passed] of checks) {
    process.stdout.write(`${label}: ${passed ? 'PASS' : 'FAIL'}\n`);
    if (!passed) process.exitCode = 1;
  }
}
