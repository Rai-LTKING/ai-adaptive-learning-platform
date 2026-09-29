import { parseDocxQuiz } from './docx-quiz-parser';
import { parseTextQuiz } from './text-quiz-parser';
import { QuizParseResult, ParsedQuestionItem, decodeHtmlEntities } from './types';
import { parseQuizPackageXml } from '../../modules/quiz/quiz-xml.service';

export * from './types';

async function extractPdfText(buffer: Buffer): Promise<string> {
  // @ts-ignore
  const pdfModule = require('pdf-parse');
  if (typeof pdfModule === 'function') {
    const data = await pdfModule(buffer);
    return data?.text || '';
  }
  if (pdfModule && typeof pdfModule.default === 'function') {
    const data = await pdfModule.default(buffer);
    return data?.text || '';
  }
  if (pdfModule && pdfModule.PDFParse) {
    const parser = new pdfModule.PDFParse({ data: buffer });
    const textResult = await parser.getText();
    return (textResult && textResult.text) ? textResult.text : '';
  }
  throw new Error('Thư viện pdf-parse không tương thích với tệp PDF.');
}

// CSV parser helper
function parseCsvQuiz(csvContent: string, fileName: string): QuizParseResult {
  const lines = csvContent.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return {
      fileName,
      fileType: 'CSV',
      totalDetected: 0,
      validCount: 0,
      warningCount: 0,
      questions: [],
      generalWarnings: ['Tệp CSV rỗng.']
    };
  }

  const delimiter = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';
  const hasHeader = /câu\s*hỏi|question|nội\s*dung|content/i.test(lines[0]);
  const dataLines = hasHeader ? lines.slice(1) : lines;

  const questions: ParsedQuestionItem[] = [];
  let validCount = 0;
  let warningCount = 0;

  for (let i = 0; i < dataLines.length; i++) {
    const rawLine = dataLines[i];
    // Split taking care of quotes
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let c = 0; c < rawLine.length; c++) {
      const char = rawLine[c];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === delimiter && !inQuotes) {
        cols.push(cur.trim().replace(/^"|"$/g, ''));
        cur = '';
      } else {
        cur += char;
      }
    }
    cols.push(cur.trim().replace(/^"|"$/g, ''));

    if (cols.length >= 5) {
      const content = cols[0];
      const optA = cols[1] || '';
      const optB = cols[2] || '';
      const optC = cols[3] || '';
      const optD = cols[4] || '';
      let correct = (cols[5] || 'A').toUpperCase().trim();
      if (!['A', 'B', 'C', 'D'].includes(correct)) {
        correct = correct.startsWith('B') ? 'B' : correct.startsWith('C') ? 'C' : correct.startsWith('D') ? 'D' : 'A';
      }
      const explanation = cols[6] || '';
      const qIndex = i + 1;
      const warnings: string[] = [];

      if (!content) warnings.push('Nội dung câu hỏi trống.');

      const item: ParsedQuestionItem = {
        id: `csv-q-${qIndex}`,
        index: qIndex,
        content: decodeHtmlEntities(content),
        options: [
          decodeHtmlEntities(optA),
          decodeHtmlEntities(optB),
          decodeHtmlEntities(optC),
          decodeHtmlEntities(optD)
        ],
        correct_answer: correct,
        explanation: decodeHtmlEntities(explanation),
        detectionMethod: 'KEYWORD_SYNTAX',
        status: warnings.length === 0 ? 'VALID' : 'WARNING',
        warnings
      };

      if (warnings.length === 0) validCount++;
      else warningCount++;

      questions.push(item);
    }
  }

  return {
    fileName,
    fileType: 'CSV',
    totalDetected: questions.length,
    validCount,
    warningCount,
    questions,
    generalWarnings: []
  };
}

// JSON parser helper
function parseJsonQuiz(jsonContent: string, fileName: string): QuizParseResult {
  try {
    const raw = JSON.parse(jsonContent);
    const list = Array.isArray(raw) ? raw : raw.questions || [];
    const questions: ParsedQuestionItem[] = [];
    let validCount = 0;
    let warningCount = 0;

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const qIndex = i + 1;
      const content = item.content || item.question || item.CauHoi || '';
      const rawOpts = Array.isArray(item.options) ? item.options : [
        item.optionA || item.a || '',
        item.optionB || item.b || '',
        item.optionC || item.c || '',
        item.optionD || item.d || ''
      ];

      const standardLetters = ['A', 'B', 'C', 'D'];
      const formattedOpts = rawOpts.map((opt: any, idx: number) => {
        const text = String(opt || '').replace(/^[A-D][\.\:\)]\s*/i, '').trim();
        return `${standardLetters[idx] || 'A'}. ${text}`;
      });

      let correct = String(item.correct_answer || item.correctAnswer || item.answer || 'A').toUpperCase().trim();
      if (!['A', 'B', 'C', 'D'].includes(correct)) correct = 'A';

      const warnings: string[] = [];
      if (!content) warnings.push('Nội dung câu hỏi trống.');
      if (formattedOpts.length < 4) warnings.push('Câu hỏi có ít hơn 4 lựa chọn.');

      const q: ParsedQuestionItem = {
        id: `json-q-${qIndex}`,
        index: qIndex,
        content: decodeHtmlEntities(content),
        options: formattedOpts.map((opt: string) => decodeHtmlEntities(opt)),
        correct_answer: correct,
        explanation: decodeHtmlEntities(item.explanation || item.giaiThich || ''),
        detectionMethod: 'KEYWORD_SYNTAX',
        status: warnings.length === 0 ? 'VALID' : 'WARNING',
        warnings
      };

      if (warnings.length === 0) validCount++;
      else warningCount++;

      questions.push(q);
    }

    return {
      fileName,
      fileType: 'JSON',
      totalDetected: questions.length,
      validCount,
      warningCount,
      questions,
      generalWarnings: []
    };
  } catch (err: any) {
    return {
      fileName,
      fileType: 'JSON',
      totalDetected: 0,
      validCount: 0,
      warningCount: 0,
      questions: [],
      generalWarnings: ['Tệp JSON sai cú pháp: ' + err.message]
    };
  }
}

/**
 * Main coordinator function to parse any uploaded quiz file
 */
export async function parseQuizFile(buffer: Buffer, originalname: string, mimetype?: string): Promise<QuizParseResult> {
  const lowerName = originalname.toLowerCase();

  // Versioned internal XML preserves all question types, answer keys and media references.
  if (lowerName.endsWith('.xml') || ['application/xml', 'text/xml'].includes(mimetype || '')) {
    const document = parseQuizPackageXml(buffer);
    return {
      fileName: originalname,
      fileType: 'XML',
      totalDetected: document.questions.length,
      validCount: document.questions.length,
      warningCount: 0,
      questions: document.questions.map((question, index) => ({
        id: question.id || `xml-q-${index + 1}`,
        index: index + 1,
        content: question.content,
        options: Array.isArray(question.options)
          ? question.options.map((option: any) => typeof option === 'string' ? option : String(option.text || ''))
          : [],
        correct_answer: toLegacyPreviewAnswer(question.answerKey),
        explanation: question.explanation || '',
        detectionMethod: 'KEYWORD_SYNTAX',
        status: 'VALID',
        warnings: [],
        type: question.type,
        content_blocks: Array.isArray(question.contentBlocks) ? question.contentBlocks : undefined,
        interaction_config: question.interactionConfig as Record<string, unknown>,
        answer_key: question.answerKey as Record<string, unknown>,
        grading_config: question.gradingConfig as Record<string, unknown>,
        points: question.points,
        taxonomy: question.taxonomy as Record<string, unknown>,
      })),
      generalWarnings: [],
      metadata: document.metadata,
      blueprint: document.blueprint,
    };
  }

  // 1. DOCX
  if (lowerName.endsWith('.docx') || mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return await parseDocxQuiz(buffer, originalname);
  }

  // 2. PDF
  if (lowerName.endsWith('.pdf') || mimetype === 'application/pdf') {
    try {
      const text = await extractPdfText(buffer);
      if (!text || !text.trim()) {
        throw new Error('Tệp PDF không chứa văn bản có thể đọc được (có thể là ảnh scan).');
      }
      return parseTextQuiz(text, originalname, 'PDF');
    } catch (pdfErr: any) {
      return {
        fileName: originalname,
        fileType: 'PDF',
        totalDetected: 0,
        validCount: 0,
        warningCount: 0,
        questions: [],
        generalWarnings: ['Không thể trích xuất văn bản từ tệp PDF: ' + (pdfErr?.message || 'Tệp có thể là ảnh scan hoặc có mật khẩu.')]
      };
    }
  }

  // 3. JSON
  if (lowerName.endsWith('.json') || mimetype === 'application/json') {
    const jsonStr = buffer.toString('utf-8');
    return parseJsonQuiz(jsonStr, originalname);
  }

  // 4. CSV
  if (lowerName.endsWith('.csv') || mimetype === 'text/csv') {
    const csvStr = buffer.toString('utf-8');
    return parseCsvQuiz(csvStr, originalname);
  }

  // 5. TXT / Default fallback
  const textContent = buffer.toString('utf-8');
  return parseTextQuiz(textContent, originalname, 'TXT');
}

function toLegacyPreviewAnswer(answerKey: unknown): string | null {
  if (!answerKey || typeof answerKey !== 'object') return null;
  const key = answerKey as Record<string, any>;
  if (key.optionId !== undefined) return String(key.optionId);
  if (Array.isArray(key.optionIds)) return key.optionIds.map(String).join(',');
  if (key.value !== undefined) return String(key.value);
  if (Array.isArray(key.acceptedAnswers) && key.acceptedAnswers.length) return String(key.acceptedAnswers[0]);
  return null;
}
