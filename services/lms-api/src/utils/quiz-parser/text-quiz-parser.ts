import { ParsedQuestionItem, QuizParseResult } from './types';

// Extract Answer Key Table from the end of text
function extractAnswerKeyMap(fullText: string): Map<number, string> {
  const answerMap = new Map<number, string>();
  const keyHeaderMatch = fullText.search(/(?:bảng\s*đáp\s*án|đáp\s*án\s*tham\s*khảo|answer\s*key|bảng\s*kết\s*quả)/i);
  if (keyHeaderMatch === -1) return answerMap;

  const keySection = fullText.slice(keyHeaderMatch);
  const regex = /(?:câu\s*)?(\d+)\s*[\.\:\-\s]\s*([A-D])\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(keySection)) !== null) {
    const qNum = parseInt(match[1], 10);
    const ans = match[2].toUpperCase();
    if (!isNaN(qNum) && !answerMap.has(qNum)) {
      answerMap.set(qNum, ans);
    }
  }

  return answerMap;
}

interface RawTextQuestionBlock {
  index: number;
  questionLines: string[];
  rawOptions: { letter: string; text: string; hasStar: boolean }[];
  explicitAnswer?: string;
  explanation?: string;
}

export function parseTextQuiz(rawText: string, fileName: string, fileType = 'TXT'): QuizParseResult {
  const lines = rawText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return {
      fileName,
      fileType,
      totalDetected: 0,
      validCount: 0,
      warningCount: 0,
      questions: [],
      generalWarnings: ['Tệp không có nội dung văn bản.']
    };
  }

  const answerKeyMap = extractAnswerKeyMap(rawText);
  const questionBlocks: RawTextQuestionBlock[] = [];
  let currentBlock: RawTextQuestionBlock | null = null;
  let questionCounter = 0;

  const questionStartRegex = /^(?:câu|question|q)?\s*(\d+)[\.\:\)\/]\s*(.*)$/i;
  const singleOptionStartRegex = /^(?:\*|\[x\])?\s*([A-D])[\.\:\)]\s*(.*)$/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check if end of file answer key section reached
    if (/^(?:bảng\s*đáp\s*án|đáp\s*án\s*tham\s*khảo|answer\s*key)\b/i.test(line)) {
      break;
    }

    // Explicit answer tag: [Đáp án: A] or Đáp án: B
    const explicitAnsMatch = line.match(/(?:\[?\s*đáp\s*án\s*[\:\=]?\s*([A-D])\s*\]?|key\s*[\:\=]?\s*([A-D]))/i);
    if (explicitAnsMatch && currentBlock) {
      currentBlock.explicitAnswer = (explicitAnsMatch[1] || explicitAnsMatch[2]).toUpperCase();
      continue;
    }

    // Explanation tag: Giải thích: ... or Lời giải: ...
    const explanationMatch = line.match(/^(?:giải\s*thích|lời\s*giải|hướng\s*dẫn\s*giải)\s*[\:\-]\s*(.*)$/i);
    if (explanationMatch && currentBlock) {
      currentBlock.explanation = explanationMatch[1];
      continue;
    }

    // Check inline options: e.g. "A. Đúng    B. Sai    C. Không rõ    D. Cả A và B"
    const inlineMatches: { letter: string; text: string; hasStar: boolean }[] = [];
    const inlineRegex = /(?:^|\s)(?:\*|\[x\])?\s*([A-D])[\.\:\)]\s*([\s\S]*?)(?=(?:\s+(?:\*|\[x\])?\s*[A-D][\.\:\)])|$)/gi;
    let tempMatch: RegExpExecArray | null;

    const optionLetterCount = (line.match(/\b[A-D][\.\:\)]/g) || []).length;
    if (optionLetterCount >= 2) {
      while ((tempMatch = inlineRegex.exec(line)) !== null) {
        const letter = tempMatch[1].toUpperCase();
        const content = tempMatch[2].trim();
        const fullMatched = tempMatch[0];
        if (content) {
          inlineMatches.push({
            letter,
            text: content,
            hasStar: fullMatched.includes('*') || fullMatched.includes('[x]')
          });
        }
      }
    }

    if (inlineMatches.length >= 2 && currentBlock) {
      for (const opt of inlineMatches) {
        currentBlock.rawOptions.push(opt);
      }
      continue;
    }

    // Check single option on line
    const singleOptionMatch = line.match(singleOptionStartRegex);
    if (singleOptionMatch && currentBlock) {
      const letter = singleOptionMatch[1].toUpperCase();
      const content = singleOptionMatch[2].trim();
      const hasStar = line.startsWith('*') || line.startsWith('[x]') || line.includes(`*${letter}.`) || line.includes(`${letter}*.`);
      currentBlock.rawOptions.push({
        letter,
        text: content,
        hasStar
      });
      continue;
    }

    // Check question start
    const questionMatch = line.match(questionStartRegex);
    const isValidQuestionStart = questionMatch && (
      /câu|question|q/i.test(line) ||
      !currentBlock ||
      currentBlock.rawOptions.length >= 2
    );

    if (isValidQuestionStart && questionMatch) {
      questionCounter++;
      const explicitNum = parseInt(questionMatch[1], 10);
      const questionIndex = isNaN(explicitNum) ? questionCounter : explicitNum;

      currentBlock = {
        index: questionIndex,
        questionLines: [questionMatch[2] || ''],
        rawOptions: []
      };
      questionBlocks.push(currentBlock);
      continue;
    }

    // Multi-line continuation
    if (currentBlock) {
      if (currentBlock.rawOptions.length === 0) {
        currentBlock.questionLines.push(line);
      } else {
        const lastOpt = currentBlock.rawOptions[currentBlock.rawOptions.length - 1];
        lastOpt.text += ' ' + line;
      }
    }
  }

  // Convert raw blocks to final output
  const finalQuestions: ParsedQuestionItem[] = [];
  let validCount = 0;
  let warningCount = 0;

  for (let i = 0; i < questionBlocks.length; i++) {
    const qb = questionBlocks[i];
    const qIndex = i + 1;
    const itemWarnings: string[] = [];

    const fullQuestionText = qb.questionLines.join(' ').trim();
    const optionsArray: string[] = [];
    let detectedAnswer: string | null = null;
    let detectionMethod: ParsedQuestionItem['detectionMethod'] = 'MANUAL_REQUIRED';

    // 1. Explicit answer tag
    if (qb.explicitAnswer) {
      detectedAnswer = qb.explicitAnswer;
      detectionMethod = 'KEYWORD_SYNTAX';
    }

    // 2. Star marked option
    if (!detectedAnswer) {
      const starOpt = qb.rawOptions.find(o => o.hasStar);
      if (starOpt) {
        detectedAnswer = starOpt.letter;
        detectionMethod = 'KEYWORD_SYNTAX';
      }
    }

    // 3. Answer Key Map
    if (!detectedAnswer && answerKeyMap.has(qb.index)) {
      detectedAnswer = answerKeyMap.get(qb.index)!;
      detectionMethod = 'ANSWER_KEY_TABLE';
    }

    // Format options A, B, C, D
    const standardLetters = ['A', 'B', 'C', 'D'];
    for (let optIdx = 0; optIdx < Math.max(qb.rawOptions.length, 4); optIdx++) {
      const fallbackLetter = standardLetters[optIdx] || String.fromCharCode(65 + optIdx);
      const existingOpt = qb.rawOptions[optIdx];
      if (existingOpt) {
        const cleanText = existingOpt.text.replace(/^[A-D][\.\:\)]\s*/i, '').trim();
        optionsArray.push(`${existingOpt.letter}. ${cleanText}`);
      } else {
        optionsArray.push(`${fallbackLetter}. [Chưa có nội dung]`);
      }
    }

    if (!detectedAnswer) {
      detectedAnswer = 'A';
      detectionMethod = 'DEFAULT_FALLBACK';
      itemWarnings.push('Không phát hiện ký hiệu đáp án đúng (* hoặc Đáp án: X). Mặc định chọn A, vui lòng kiểm tra lại.');
    }

    if (qb.rawOptions.length < 4) {
      itemWarnings.push(`Câu hỏi chỉ có ${qb.rawOptions.length}/4 lựa chọn.`);
    }

    if (!fullQuestionText) {
      itemWarnings.push('Nội dung câu hỏi bị trống.');
    }

    const isValid = itemWarnings.length === 0;
    if (isValid) {
      validCount++;
    } else {
      warningCount++;
    }

    finalQuestions.push({
      id: `parsed-q-${qIndex}`,
      index: qIndex,
      content: fullQuestionText,
      options: optionsArray,
      correct_answer: detectedAnswer,
      explanation: qb.explanation || '',
      detectionMethod,
      status: isValid ? 'VALID' : 'WARNING',
      warnings: itemWarnings
    });
  }

  return {
    fileName,
    fileType,
    totalDetected: finalQuestions.length,
    validCount,
    warningCount,
    questions: finalQuestions,
    generalWarnings: []
  };
}
