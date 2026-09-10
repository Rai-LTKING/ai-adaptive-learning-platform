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

interface RawOptionItem {
  letter: string;
  text: string;
  hasStar: boolean;
}

interface RawTextQuestionBlock {
  index: number;
  questionLines: string[];
  rawOptions: RawOptionItem[];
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

  // Filter prompt lines like "Select one:", "Select one or more:", "Chọn một đáp án:"
  const isIgnoredPrompt = (t: string) =>
    /^(?:select\s+one(?:\s+or\s+more)?|chọn\s+(?:một\s+)?đáp\s+án|choose\s+the\s+correct\s+answer)[\:\.]?$/i.test(t.trim());

  // Filter top-level document title headers
  const isDocHeader = (t: string) =>
    /^(?:bộ\s*câu\s*hỏi|đề\s*thi|đề\s*kiểm\s*tra|trường\s*đại\s*học|khoa\s*cntt|môn\s*học|học\s*phần|thời\s*gian\s*làm\s*bài)\b/i.test(t.trim());

  const questionBlocks: RawTextQuestionBlock[] = [];
  let pendingQuestionLines: string[] = [];
  let currentOptions: RawOptionItem[] = [];
  let currentExplicitAns: string | undefined = undefined;
  let currentExplanation: string | undefined = undefined;

  function commitQuestion() {
    if (pendingQuestionLines.length === 0 && currentOptions.length === 0) return;

    if (questionBlocks.length === 0) {
      pendingQuestionLines = pendingQuestionLines.filter(line => !isDocHeader(line));
    }

    const content = pendingQuestionLines.join('\n').trim();
    if (content && currentOptions.length >= 2) {
      questionBlocks.push({
        index: questionBlocks.length + 1,
        questionLines: [content],
        rawOptions: [...currentOptions],
        explicitAnswer: currentExplicitAns,
        explanation: currentExplanation
      });
    }

    pendingQuestionLines = [];
    currentOptions = [];
    currentExplicitAns = undefined;
    currentExplanation = undefined;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check if end of file answer key section reached
    if (/^(?:bảng\s*đáp\s*án|đáp\s*án\s*tham\s*khảo|answer\s*key)\b/i.test(line)) {
      commitQuestion();
      break;
    }

    // Explicit answer tag: [Đáp án: A] or Đáp án: B
    const explicitAnsMatch = line.match(/(?:\[?\s*đáp\s*án\s*[\:\=]?\s*([A-D])\s*\]?|key\s*[\:\=]?\s*([A-D]))/i);
    if (explicitAnsMatch) {
      currentExplicitAns = (explicitAnsMatch[1] || explicitAnsMatch[2]).toUpperCase();
      continue;
    }

    // Explanation tag: Giải thích: ... or Lời giải: ...
    const explanationMatch = line.match(/^(?:giải\s*thích|lời\s*giải|hướng\s*dẫn\s*giải)\s*[\:\-]\s*(.*)$/i);
    if (explanationMatch) {
      currentExplanation = explanationMatch[1];
      continue;
    }

    // Ignore filler prompt lines
    if (isIgnoredPrompt(line)) {
      continue;
    }

    // Check inline options: e.g. "A. Đúng    B. Sai    C. Không rõ    D. Cả A và B"
    const optionLetterCount = (line.match(/\b[A-D][\.\:\)]/gi) || []).length;
    if (optionLetterCount >= 2) {
      const inlineRegex = /(?:^|\s)(?:\*|\[x\])?\s*([A-D])[\.\:\)]\s*([\s\S]*?)(?=(?:\s+(?:\*|\[x\])?\s*[A-D][\.\:\)])|$)/gi;
      let tempMatch: RegExpExecArray | null;
      const foundOpts: RawOptionItem[] = [];

      while ((tempMatch = inlineRegex.exec(line)) !== null) {
        const letter = tempMatch[1].toUpperCase();
        const content = tempMatch[2].trim();
        const fullMatched = tempMatch[0];
        if (content) {
          foundOpts.push({
            letter,
            text: content,
            hasStar: fullMatched.includes('*') || fullMatched.includes('[x]')
          });
        }
      }

      if (foundOpts.length >= 2) {
        if (foundOpts.some(o => o.letter === 'A') && currentOptions.length >= 2) {
          commitQuestion();
        }
        for (const opt of foundOpts) {
          currentOptions.push(opt);
        }
        continue;
      }
    }

    // Check single option on line (e.g. "*A. Text", "A. Text", "A: Text", or lone "A.")
    const singleOptionMatch = line.match(/^(?:\*|\[x\])?\s*([A-D])[\.\:\)]\s*(.*)$/i);
    if (singleOptionMatch) {
      const letter = singleOptionMatch[1].toUpperCase();
      let content = singleOptionMatch[2].trim();
      const hasStar = line.startsWith('*') || line.startsWith('[x]') || line.includes(`*${letter}.`) || line.includes(`${letter}*.`);

      if (letter === 'A' && currentOptions.length >= 2) {
        commitQuestion();
      }

      // If content is empty (e.g. line was just "a."), look ahead to next line
      if (!content && i + 1 < lines.length) {
        const nextText = lines[i + 1];
        if (!/^[A-D][\.\:\)]/i.test(nextText) && !isIgnoredPrompt(nextText)) {
          content = nextText;
          i++; // advance past next line
        }
      }

      currentOptions.push({
        letter,
        text: content,
        hasStar
      });
      continue;
    }

    // Check question start
    const questionMatch = line.match(/^(?:câu|question|q)?\s*(\d+)[\.\:\)\/]\s*(.*)$/i);
    const isExplicitQuestionStart = questionMatch && (
      /câu|question|q/i.test(line) ||
      currentOptions.length >= 2 ||
      pendingQuestionLines.length === 0
    );

    if (isExplicitQuestionStart && questionMatch) {
      if (currentOptions.length >= 2) {
        commitQuestion();
      }
      const qContent = questionMatch[2] ? questionMatch[2].trim() : line;
      pendingQuestionLines.push(qContent || line);
      continue;
    }

    // If options are already gathered for current question and a non-option line appears:
    // That indicates a NEW question has begun!
    if (currentOptions.length >= 2) {
      commitQuestion();
      pendingQuestionLines.push(line);
      continue;
    }

    // Otherwise, it is part of the question text
    if (currentOptions.length === 0) {
      const bareNumberMatch = line.match(/^(\d{1,3})\s+([A-ZÀ-Ỹ].*)$/);
      if (bareNumberMatch && pendingQuestionLines.length === 0) {
        pendingQuestionLines.push(bareNumberMatch[2]);
      } else {
        pendingQuestionLines.push(line);
      }
    } else {
      // Continuation of last option
      const lastOpt = currentOptions[currentOptions.length - 1];
      lastOpt.text += ' ' + line;
    }
  }

  commitQuestion();

  // Convert raw blocks to final parsed questions
  const finalQuestions: ParsedQuestionItem[] = [];
  let validCount = 0;
  let warningCount = 0;

  for (let i = 0; i < questionBlocks.length; i++) {
    const qb = questionBlocks[i];
    const qIndex = i + 1;
    const itemWarnings: string[] = [];

    const fullQuestionText = qb.questionLines.join('\n').trim();

    let detectedAnswer: string | null = null;
    let detectionMethod: ParsedQuestionItem['detectionMethod'] = 'MANUAL_REQUIRED';

    // 1. Explicit answer tag
    if (qb.explicitAnswer) {
      detectedAnswer = qb.explicitAnswer;
      detectionMethod = 'KEYWORD_SYNTAX';
    }

    // 2. Star marked option (e.g. *A. or A*.)
    if (!detectedAnswer) {
      const starredOpts = qb.rawOptions.filter(o => o.hasStar);
      if (starredOpts.length === 1) {
        detectedAnswer = starredOpts[0].letter;
        detectionMethod = 'KEYWORD_SYNTAX';
      } else if (starredOpts.length > 1) {
        detectedAnswer = starredOpts[0].letter;
        detectionMethod = 'KEYWORD_SYNTAX';
        itemWarnings.push(`Phát hiện nhiều đáp án có dấu sao (*), chọn tạm ${detectedAnswer}.`);
      }
    }

    // 3. Answer key table map
    if (!detectedAnswer && answerKeyMap.has(qb.index)) {
      detectedAnswer = answerKeyMap.get(qb.index)!;
      detectionMethod = 'ANSWER_KEY_TABLE';
    }

    // Standardize options array without duplicate "A." prefix
    const standardLetters = ['A', 'B', 'C', 'D'];
    const optionsArray: string[] = [];

    for (let optIdx = 0; optIdx < Math.max(qb.rawOptions.length, 4); optIdx++) {
      const existingOpt = qb.rawOptions[optIdx];
      if (existingOpt) {
        const cleanOptText = existingOpt.text.replace(/^[A-D][\.\:\)]\s*/i, '').trim();
        optionsArray.push(cleanOptText || `[Lựa chọn ${standardLetters[optIdx]}]`);
      } else {
        optionsArray.push(`[Chưa có nội dung]`);
      }
    }

    // Fallback if no answer could be detected
    if (!detectedAnswer) {
      detectedAnswer = 'A';
      detectionMethod = 'MANUAL_REQUIRED';
      itemWarnings.push('Chưa phát hiện đáp án được đánh dấu. Vui lòng bấm chọn đáp án đúng (A/B/C/D) bên dưới.');
    }

    if (qb.rawOptions.length < 4) {
      itemWarnings.push(`Câu hỏi chỉ có ${qb.rawOptions.length}/4 phương án lựa chọn.`);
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
