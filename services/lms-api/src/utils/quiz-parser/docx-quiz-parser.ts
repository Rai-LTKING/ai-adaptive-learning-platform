import mammoth from 'mammoth';
import { ParsedQuestionItem, QuizParseResult } from './types';

// Helper to strip HTML tags while keeping text
function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

// Helper to check if a block of HTML contains bold or underline styling
function hasBoldOrUnderline(html: string): boolean {
  return /<(?:strong|b|u)[\s>]/i.test(html);
}

// Extract Answer Key Table from the end of document (e.g., "1.A  2.B  3.C" or "1-A, 2-B")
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
  html: string;
  text: string;
  isStyled: boolean;
}

interface RawQuestionBlock {
  index: number;
  questionLines: string[];
  rawOptions: RawOptionItem[];
  explicitAnswer?: string;
  explanation?: string;
}

export async function parseDocxQuiz(buffer: Buffer, fileName: string): Promise<QuizParseResult> {
  const options = {
    styleMap: [
      "u => u",
      "b => strong",
      "i => em",
      "strike => s"
    ]
  };

  const mammothResult = await mammoth.convertToHtml({ buffer }, options);
  const rawHtml = mammothResult.value || '';
  const warnings: string[] = [];

  if (!rawHtml.trim()) {
    return {
      fileName,
      fileType: 'DOCX',
      totalDetected: 0,
      validCount: 0,
      warningCount: 0,
      questions: [],
      generalWarnings: ['Tệp Word không chứa nội dung văn bản hoặc bị mã hóa.']
    };
  }

  // Split into paragraph/block tokens
  const rawBlocks = rawHtml
    .split(/<\/(?:p|div|li|tr)>/i)
    .map(b => b.replace(/^<(?:p|div|li|tr)[^>]*>/i, '').trim())
    .filter(Boolean);

  const fullRawText = stripHtml(rawHtml);
  const answerKeyMap = extractAnswerKeyMap(fullRawText);

  // Filter prompt lines like "Select one:", "Select one or more:", "Chọn một đáp án:"
  const isIgnoredPrompt = (t: string) =>
    /^(?:select\s+one(?:\s+or\s+more)?|chọn\s+(?:một\s+)?đáp\s+án|choose\s+the\s+correct\s+answer)[\:\.]?$/i.test(t.trim());

  // Filter top-level document title headers
  const isDocHeader = (t: string) =>
    /^(?:bộ\s*câu\s*hỏi|đề\s*thi|đề\s*kiểm\s*tra|trường\s*đại\s*học|khoa\s*cntt|môn\s*học|học\s*phần|thời\s*gian\s*làm\s*bài)\b/i.test(t.trim());

  const questionBlocks: RawQuestionBlock[] = [];
  let pendingQuestionLines: string[] = [];
  let currentOptions: RawOptionItem[] = [];
  let currentExplicitAns: string | undefined = undefined;
  let currentExplanation: string | undefined = undefined;

  function commitQuestion() {
    if (pendingQuestionLines.length === 0 && currentOptions.length === 0) return;

    // Filter out top document headers from the very first question if present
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

  for (let i = 0; i < rawBlocks.length; i++) {
    const blockHtml = rawBlocks[i];
    const text = stripHtml(blockHtml);
    if (!text) continue;

    // Check if we hit the end-of-file answer key header
    if (/^(?:bảng\s*đáp\s*án|đáp\s*án\s*tham\s*khảo|answer\s*key)\b/i.test(text)) {
      commitQuestion();
      break;
    }

    // Check for explicit answer indicator, e.g. "[Đáp án: A]" or "Đáp án: B"
    const explicitAnsMatch = text.match(/(?:\[?\s*đáp\s*án\s*[\:\=]?\s*([A-D])\s*\]?|key\s*[\:\=]?\s*([A-D]))/i);
    if (explicitAnsMatch) {
      currentExplicitAns = (explicitAnsMatch[1] || explicitAnsMatch[2]).toUpperCase();
      continue;
    }

    // Check for explanation, e.g. "Giải thích: ..."
    const explanationMatch = text.match(/^(?:giải\s*thích|lời\s*giải|hướng\s*dẫn\s*giải)\s*[\:\-]\s*(.*)$/i);
    if (explanationMatch) {
      currentExplanation = explanationMatch[1];
      continue;
    }

    // Ignore filler prompt lines
    if (isIgnoredPrompt(text)) {
      continue;
    }

    // Check if line contains inline multiple options (e.g. "A. Đúng  B. Sai  C. Không rõ  D. Khác")
    const optionLetterCount = (text.match(/\b[A-D][\.\:\)]/gi) || []).length;
    if (optionLetterCount >= 2) {
      const inlineRegex = /(?:^|\s|<[^>]+>)([A-D])[\.\:\)]\s*([\s\S]*?)(?=(?:<[^>]+>)?\s*[A-D][\.\:\)]|$)/gi;
      let tempMatch: RegExpExecArray | null;
      const foundOpts: RawOptionItem[] = [];

      while ((tempMatch = inlineRegex.exec(blockHtml)) !== null) {
        const letter = tempMatch[1].toUpperCase();
        const contentHtml = tempMatch[2].trim();
        const cleanContent = stripHtml(contentHtml);
        if (cleanContent) {
          foundOpts.push({
            letter,
            html: contentHtml,
            text: cleanContent,
            isStyled: hasBoldOrUnderline(tempMatch[0])
          });
        }
      }

      if (foundOpts.length >= 2) {
        // If we encountered 'A' and previous question already has options, commit previous question
        if (foundOpts.some(o => o.letter === 'A') && currentOptions.length >= 2) {
          commitQuestion();
        }
        for (const opt of foundOpts) {
          currentOptions.push(opt);
        }
        continue;
      }
    }

    // Check single option pattern: "A. Text", "A: Text", "A) Text", or isolated "A."
    const singleOptionMatch = text.match(/^([A-D])[\.\:\)]\s*(.*)$/i);
    if (singleOptionMatch) {
      const letter = singleOptionMatch[1].toUpperCase();
      let optText = singleOptionMatch[2].trim();
      let optHtml = blockHtml;

      // If this option is 'A' and we already accumulated options for a previous question, commit previous question
      if (letter === 'A' && currentOptions.length >= 2) {
        commitQuestion();
      }

      // If optText is empty (e.g., paragraph only contained "a."), look ahead to next paragraph for option content
      if (!optText && i + 1 < rawBlocks.length) {
        const nextText = stripHtml(rawBlocks[i + 1]);
        if (!/^[A-D][\.\:\)]/i.test(nextText) && !isIgnoredPrompt(nextText)) {
          optText = nextText;
          optHtml = rawBlocks[i + 1];
          i++; // skip next paragraph
        }
      }

      currentOptions.push({
        letter,
        html: optHtml,
        text: optText,
        isStyled: hasBoldOrUnderline(blockHtml) || hasBoldOrUnderline(optHtml)
      });
      continue;
    }

    // If we reach here, it is NOT an option.
    // Check if it's an explicit question starter like 'Câu 1:', 'Question 1:', '1.'
    const questionHeaderMatch = text.match(/^(?:câu|question|q)?\s*(\d+)[\.\:\)\/]\s*(.*)$/i);
    const isExplicitQuestionStart = questionHeaderMatch && (
      /câu|question|q/i.test(text) ||
      currentOptions.length >= 2 ||
      pendingQuestionLines.length === 0
    );

    if (isExplicitQuestionStart && questionHeaderMatch) {
      if (currentOptions.length >= 2) {
        commitQuestion();
      }
      const qContent = questionHeaderMatch[2] ? questionHeaderMatch[2].trim() : text;
      pendingQuestionLines.push(qContent || text);
      continue;
    }

    // If options are already gathered for the current question and a non-option line appears:
    // That indicates the start of a NEW question!
    if (currentOptions.length >= 2) {
      commitQuestion();
      pendingQuestionLines.push(text);
      continue;
    }

    // Otherwise, it is part of the question text (or continuation of question text)
    if (currentOptions.length === 0) {
      // Strip bare leading number like "46 Which of the items..."
      const bareNumberMatch = text.match(/^(\d{1,3})\s+([A-ZÀ-Ỹ].*)$/);
      if (bareNumberMatch && pendingQuestionLines.length === 0) {
        pendingQuestionLines.push(bareNumberMatch[2]);
      } else {
        pendingQuestionLines.push(text);
      }
    } else {
      // Continuation of last option
      const lastOpt = currentOptions[currentOptions.length - 1];
      lastOpt.text += ' ' + text;
      lastOpt.html += ' ' + blockHtml;
      if (hasBoldOrUnderline(blockHtml)) {
        lastOpt.isStyled = true;
      }
    }
  }

  // Commit last remaining question
  commitQuestion();

  // Convert raw question blocks into standardized ParsedQuestionItem format
  const finalQuestions: ParsedQuestionItem[] = [];
  let validCount = 0;
  let warningCount = 0;

  for (let i = 0; i < questionBlocks.length; i++) {
    const qb = questionBlocks[i];
    const qIndex = i + 1;
    const itemWarnings: string[] = [];

    // Question content
    const fullQuestionText = qb.questionLines.join('\n').trim();

    // Standardize options & answer detection
    let detectedAnswer: string | null = null;
    let detectionMethod: ParsedQuestionItem['detectionMethod'] = 'MANUAL_REQUIRED';

    // 1. Explicit answer tag (e.g. [Đáp án: A])
    if (qb.explicitAnswer) {
      detectedAnswer = qb.explicitAnswer;
      detectionMethod = 'KEYWORD_SYNTAX';
    }

    // 2. Styled option (Bold or Underline)
    if (!detectedAnswer) {
      const styledOpts = qb.rawOptions.filter(o => o.isStyled);
      // Only treat as bold if strictly fewer than all options are styled!
      // (Avoid false positive when the whole question & all options are bold)
      if (styledOpts.length === 1) {
        detectedAnswer = styledOpts[0].letter;
        detectionMethod = /<u>/i.test(styledOpts[0].html) ? 'UNDERLINE_FORMAT' : 'BOLD_FORMAT';
      } else if (styledOpts.length > 1 && styledOpts.length < qb.rawOptions.length) {
        detectedAnswer = styledOpts[0].letter;
        detectionMethod = 'BOLD_FORMAT';
        itemWarnings.push(`Phát hiện nhiều đáp án được in đậm (${styledOpts.map(o => o.letter).join(', ')}), chọn tạm ${detectedAnswer}.`);
      }
    }

    // 3. Answer key table map from document end
    if (!detectedAnswer && answerKeyMap.has(qb.index)) {
      detectedAnswer = answerKeyMap.get(qb.index)!;
      detectionMethod = 'ANSWER_KEY_TABLE';
    }

    // Build cleaned options array without duplicate "A." prefix
    const standardLetters = ['A', 'B', 'C', 'D'];
    const optionsArray: string[] = [];

    for (let optIdx = 0; optIdx < Math.max(qb.rawOptions.length, 4); optIdx++) {
      const existingOpt = qb.rawOptions[optIdx];
      if (existingOpt) {
        // Strip duplicate "A." prefix from text so UI renders cleanly
        const cleanOptText = existingOpt.text.replace(/^[A-D][\.\:\)]\s*/i, '').trim();
        optionsArray.push(cleanOptText || `[Lựa chọn ${standardLetters[optIdx]}]`);
      } else {
        optionsArray.push(`[Chưa có nội dung]`);
      }
    }

    // Fallback if no answer could be detected
    if (!detectedAnswer) {
      detectedAnswer = 'A'; // default fallback for radio buttons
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
    fileType: 'DOCX',
    totalDetected: finalQuestions.length,
    validCount,
    warningCount,
    questions: finalQuestions,
    generalWarnings: warnings
  };
}
