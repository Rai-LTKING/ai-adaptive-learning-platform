/**
 * Đẩy riêng thư mục `services/ai-service` lên Hugging Face Spaces (Docker SDK, 16GB RAM Free)
 * mà không làm ảnh hưởng lịch sử git của monorepo gốc.
 *
 * Cách dùng:
 *   npm run deploy:hf -- https://huggingface.co/spaces/<username>/<space-name>
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoUrl = process.argv[2]?.trim();
if (!repoUrl || !repoUrl.startsWith('https://huggingface.co/spaces/')) {
  console.error('Cách dùng: npm run deploy:hf -- https://huggingface.co/spaces/<username>/<space-name>');
  process.exit(1);
}

const sourceDir = path.resolve(process.cwd(), 'services', 'ai-service');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lms-hf-space-'));

const EXCLUDED = new Set(['.venv', '__pycache__', '.pytest_cache', '.env', 'tests', 'eval']);

function copyFiltered(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (EXCLUDED.has(entry.name) || entry.name.startsWith('.env.')) {
      if (entry.name !== '.env.example') continue;
    }
    if (entry.name.endsWith('.pyc')) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      // Bỏ qua dữ liệu thô ml/data và ml/reports để gói đẩy lên nhẹ nhất, chỉ giữ ml/models và ml/*.py
      if (path.basename(src) === 'ml' && (entry.name === 'data' || entry.name === 'reports')) continue;
      copyFiltered(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

try {
  console.log(`📦 Đang chuẩn bị mã nguồn ai-service tại: ${tempDir}`);
  copyFiltered(sourceDir, tempDir);

  const runGit = (args) => execFileSync('git', args, { cwd: tempDir, stdio: 'inherit' });
  runGit(['init', '-b', 'main']);
  runGit(['add', '-A']);
  runGit(['commit', '-m', 'chore(deploy): sync ai-service to Hugging Face Space']);
  console.log(`🚀 Đang đẩy lên Hugging Face Space: ${repoUrl}`);
  console.log('💡 Khi được hỏi Password, hãy dán Hugging Face Access Token (quyền Write) của bạn.');
  runGit(['push', '--force', repoUrl, 'main']);
  console.log('✅ Đã đẩy ai-service lên Hugging Face Space thành công!');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
