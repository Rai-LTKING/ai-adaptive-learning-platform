import { ParsedQuestionItem, QuizParseResult, decodeHtmlEntities } from './types';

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
  // Filter out PDF headers, footers, watermarks, and empty lines
  const isIgnored = (line: string) => {
    const t = line.trim();
    return (
      !t ||
      /^(?:downloaded\s+by|lomoarcpsd|studeersnel|studocu|dit\s+document|scan\s+to\s+open)/i.test(t) ||
      /^(?:pretest\s*-\s*nội\s*dung|thực\s*tập\s*doanh\s*nghiệp|trường\s*đại\s*học)/i.test(t) ||
      /^--\s*\d+\s+of\s+\d+\s*--$/i.test(t) ||
      /^(?:page|trang)\s*\d+(?:\s*\/\s*\d+)?$/i.test(t) ||
      /^-\s*\d+\s*-$/i.test(t)
    );
  };

  const lines = rawText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => !isIgnored(l));

  if (lines.length === 0) {
    return {
      fileName,
      fileType,
      totalDetected: 0,
      validCount: 0,
      warningCount: 0,
      questions: [],
      generalWarnings: ['Tệp không có nội dung câu hỏi hợp lệ.']
    };
  }

  const answerKeyMap = extractAnswerKeyMap(rawText);

  const isPrompt = (t: string) =>
    /^(?:select\s+one(?:\s+or\s+more)?|chọn\s+(?:một\s+)?đáp\s+án|choose\s+the\s+correct\s+answer)[\:\.]?$/i.test(t.trim());

  const questionBlocks: RawTextQuestionBlock[] = [];
  let pendingQuestion: string | null = null;
  let currentOptions: RawOptionItem[] = [];
  let currentExplicitAns: string | undefined = undefined;
  let currentExplanation: string | undefined = undefined;

  function commitQuestion() {
    if (!pendingQuestion && currentOptions.length === 0) return;

    const content = (pendingQuestion || '').trim();
    if (content && currentOptions.length >= 2) {
      questionBlocks.push({
        index: questionBlocks.length + 1,
        questionLines: [content],
        rawOptions: [...currentOptions],
        explicitAnswer: currentExplicitAns,
        explanation: currentExplanation
      });
    }

    pendingQuestion = null;
    currentOptions = [];
    currentExplicitAns = undefined;
    currentExplanation = undefined;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check end of document answer key section
    if (/^(?:bảng\s*đáp\s*án|đáp\s*án\s*tham\s*khảo|answer\s*key)\b/i.test(line)) {
      commitQuestion();
      break;
    }

    // Check explicit answer: e.g. "Answer: 20", "Answer: None of the above", "Đáp án: A", "[Đáp án: B]"
    const ansMatch = line.match(/^(?:\[?\s*(?:đáp\s*án|answer|key)\s*[\:\=]?\s*(.*?)\s*\]?)$/i);
    if (ansMatch) {
      const val = ansMatch[1].trim();
      if (/^[A-D]$/i.test(val)) {
        currentExplicitAns = val.toUpperCase();
      } else {
        for (const opt of currentOptions) {
          if (opt.text.toLowerCase().includes(val.toLowerCase()) || val.toLowerCase().includes(opt.text.toLowerCase())) {
            currentExplicitAns = opt.letter;
            break;
          }
        }
        if (!currentExplicitAns) currentExplicitAns = 'A';
      }
      continue;
    }

    // Explanation tag: Giải thích: ... or Lời giải: ...
    const explanationMatch = line.match(/^(?:giải\s*thích|lời\s*giải|hướng\s*dẫn\s*giải)\s*[\:\-]\s*(.*)$/i);
    if (explanationMatch) {
      currentExplanation = explanationMatch[1];
      continue;
    }

    // If next line is a prompt (e.g. "Select one:"), current line is definitely a question!
    if (i + 1 < lines.length && isPrompt(lines[i + 1])) {
      commitQuestion();
      pendingQuestion = line.replace(/^(?:câu|question|q)?\s*\d+[\.\:\)\/\s]\s*/i, '').trim() || line;
      continue;
    }

    if (isPrompt(line)) {
      continue;
    }

    // Lookahead: If current line is followed by "b." or "B.", and currentOptions is empty, current line is Option A
    const nextIsOptionB = i + 1 < lines.length && /^[B|b][\.\:\)]\s*/.test(lines[i + 1].trim());
    if (nextIsOptionB && currentOptions.length === 0 && pendingQuestion && !/^[A-D][\.\:\)]/i.test(line)) {
      currentOptions.push({
        letter: 'A',
        text: line.trim(),
        hasStar: line.startsWith('*')
      });
      continue;
    }

    // Check single option: a. Text, a) Text, A. Text, A: Text, or lone a.
    const singleOptionMatch = line.match(/^(?:\*|\[x\])?\s*([a-d])[\.\:\)]\s*(.*)$/i);
    if (singleOptionMatch) {
      const letter = singleOptionMatch[1].toUpperCase();
      let content = singleOptionMatch[2].trim();
      const hasStar = line.startsWith('*') || line.startsWith('[x]') || line.includes(`*${letter}.`) || line.includes(`${letter}*.`);

      if (letter === 'A' && currentOptions.length >= 2) {
        commitQuestion();
      }

      // Lookahead if line was just "a."
      if (!content && i + 1 < lines.length) {
        const nextText = lines[i + 1];
        if (!/^[a-d][\.\:\)]/i.test(nextText) && !isPrompt(nextText) && !/^answer[\:\=]/i.test(nextText)) {
          content = nextText;
          i++; // advance past next line
        }
      }

      currentOptions.push({
        letter,
        text: content,
        hasStar
      });

      if (currentOptions.length === 4) {
        commitQuestion();
      }
      continue;
    }

    // Check question start: "1. Text", "10.Which...", "Câu 1: Text", "Question 1:", or "46 Which..."
    const questionMatch = line.match(/^(?:câu|question|q)?\s*(\d+)[\.\:\)\/\s]\s*(.*)$/i);
    if (questionMatch && (questionMatch[2] || '').trim().length > 0) {
      commitQuestion();
      pendingQuestion = questionMatch[2].trim();
      continue;
    }

    // If options >= 2 and a regular non-option line appears, start next question
    if (currentOptions.length >= 2) {
      commitQuestion();
      pendingQuestion = line;
      continue;
    }

    // If options are being gathered, multiline text belongs to the current option!
    if (currentOptions.length > 0 && currentOptions.length < 4) {
      const lastOpt = currentOptions[currentOptions.length - 1];
      lastOpt.text += (lastOpt.text ? ' ' : '') + line;
      continue;
    }

    // Otherwise, continuation of question statement
    if (!pendingQuestion) {
      pendingQuestion = line;
    } else {
      pendingQuestion += '\n' + line;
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

    // Clean options array without duplicate "A." prefix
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
      content: decodeHtmlEntities(fullQuestionText),
      options: optionsArray.map(opt => decodeHtmlEntities(opt)),
      correct_answer: detectedAnswer,
      explanation: decodeHtmlEntities(qb.explanation || ''),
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
