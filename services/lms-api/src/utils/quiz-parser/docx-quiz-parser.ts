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
  
  // Find where answer key section begins
  const keyHeaderMatch = fullText.search(/(?:bảng\s*đáp\s*án|đáp\s*án\s*tham\s*khảo|answer\s*key|bảng\s*kết\s*quả)/i);
  if (keyHeaderMatch === -1) return answerMap;

  const keySection = fullText.slice(keyHeaderMatch);
  // Match patterns like "1.A", "1: B", "1 - C", "Câu 1: D"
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

interface RawQuestionBlock {
  index: number;
  questionHtmlLines: string[];
  rawOptions: { letter: string; html: string; text: string; isStyled: boolean }[];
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

  // Split into paragraph-like tokens
  const rawBlocks = rawHtml
    .split(/<\/(?:p|div|li|tr)>/i)
    .map(b => b.replace(/^<(?:p|div|li|tr)[^>]*>/i, '').trim())
    .filter(Boolean);

  const fullRawText = stripHtml(rawHtml);
  const answerKeyMap = extractAnswerKeyMap(fullRawText);

  const questionBlocks: RawQuestionBlock[] = [];
  let currentBlock: RawQuestionBlock | null = null;
  let questionCounter = 0;

  // Regex patterns
  // Matches: "Câu 1.", "Câu 1:", "Question 1.", "Q1:", "1.", "1/"
  const questionStartRegex = /^(?:<[^>]+>)*\s*(?:câu|question|q)?\s*(\d+)[\.\:\)\/]\s*(.*)$/i;

  // Matches option prefixes: A., B., C., D. (with optional HTML tags)
  const singleOptionStartRegex = /^(?:<[^>]+>)*\s*([A-D])[\.\:\)]\s*(.*)$/i;

  for (let i = 0; i < rawBlocks.length; i++) {
    const blockHtml = rawBlocks[i];
    const blockText = stripHtml(blockHtml);

    if (!blockText) continue;

    // Check if we hit the end-of-file answer key header
    if (/^(?:bảng\s*đáp\s*án|đáp\s*án\s*tham\s*khảo|answer\s*key)\b/i.test(blockText)) {
      break;
    }

    // Check for explicit answer indicator for current question, e.g., "[Đáp án: A]" or "Đáp án: B"
    const explicitAnsMatch = blockText.match(/(?:\[?\s*đáp\s*án\s*[\:\=]?\s*([A-D])\s*\]?|key\s*[\:\=]?\s*([A-D]))/i);
    if (explicitAnsMatch && currentBlock) {
      currentBlock.explicitAnswer = (explicitAnsMatch[1] || explicitAnsMatch[2]).toUpperCase();
      continue;
    }

    // Check for explanation, e.g., "Giải thích: ..." or "Lời giải: ..."
    const explanationMatch = blockText.match(/^(?:giải\s*thích|lời\s*giải|hướng\s*dẫn\s*giải)\s*[\:\-]\s*(.*)$/i);
    if (explanationMatch && currentBlock) {
      currentBlock.explanation = explanationMatch[1];
      continue;
    }

    // Check if line contains inline multiple options: e.g. "A. Hà Nội   B. Hải Phòng   C. Đà Nẵng   D. Cần Thơ"
    const inlineMatches: { letter: string; html: string; text: string; isStyled: boolean }[] = [];
    const inlineRegex = /(?:^|\s|<[^>]+>)([A-D])[\.\:\)]\s*([\s\S]*?)(?=(?:<[^>]+>)?\s*[A-D][\.\:\)]|$)/gi;
    let tempMatch: RegExpExecArray | null;
    
    // Only test inline splitting if line has at least 2 distinct option indicators
    const optionLetterCount = (blockText.match(/\b[A-D][\.\:\)]/g) || []).length;
    if (optionLetterCount >= 2) {
      while ((tempMatch = inlineRegex.exec(blockHtml)) !== null) {
        const letter = tempMatch[1].toUpperCase();
        const optionContentHtml = tempMatch[2].trim();
        if (optionContentHtml) {
          inlineMatches.push({
            letter,
            html: optionContentHtml,
            text: stripHtml(optionContentHtml),
            isStyled: hasBoldOrUnderline(tempMatch[0])
          });
        }
      }
    }

    if (inlineMatches.length >= 2 && currentBlock) {
      // Add all inline options found
      for (const opt of inlineMatches) {
        currentBlock.rawOptions.push(opt);
      }
      continue;
    }

    // Check single option line
    const singleOptionMatch = blockHtml.match(singleOptionStartRegex);
    if (singleOptionMatch && currentBlock) {
      const letter = singleOptionMatch[1].toUpperCase();
      const optionContentHtml = singleOptionMatch[2].trim();
      currentBlock.rawOptions.push({
        letter,
        html: optionContentHtml,
        text: stripHtml(optionContentHtml),
        isStyled: hasBoldOrUnderline(blockHtml)
      });
      continue;
    }

    // Check if new question starts
    const questionMatch = blockHtml.match(questionStartRegex);
    // Extra validation: only treat "1." as a question if we are either at start or previous question already has options
    const isValidQuestionStart = questionMatch && (
      /câu|question|q/i.test(blockText) ||
      !currentBlock ||
      currentBlock.rawOptions.length >= 2
    );

    if (isValidQuestionStart && questionMatch) {
      questionCounter++;
      const explicitNum = parseInt(questionMatch[1], 10);
      const questionIndex = isNaN(explicitNum) ? questionCounter : explicitNum;

      currentBlock = {
        index: questionIndex,
        questionHtmlLines: [questionMatch[2] || ''],
        rawOptions: []
      };
      questionBlocks.push(currentBlock);
      continue;
    }

    // Continuation of question text or option text
    if (currentBlock) {
      if (currentBlock.rawOptions.length === 0) {
        // Still part of question content (e.g. multi-line question or code snippet)
        currentBlock.questionHtmlLines.push(blockHtml);
      } else {
        // Append to last option
        const lastOpt = currentBlock.rawOptions[currentBlock.rawOptions.length - 1];
        lastOpt.html += ' ' + blockHtml;
        lastOpt.text += ' ' + blockText;
        if (hasBoldOrUnderline(blockHtml)) {
          lastOpt.isStyled = true;
        }
      }
    }
  }

  // Convert raw blocks to final parsed questions
  const finalQuestions: ParsedQuestionItem[] = [];
  let validCount = 0;
  let warningCount = 0;

  for (let i = 0; i < questionBlocks.length; i++) {
    const qb = questionBlocks[i];
    const qIndex = i + 1;
    const itemWarnings: string[] = [];

    // Clean question content
    const fullQuestionText = stripHtml(qb.questionHtmlLines.join(' ')).trim();

    // Standardize options A, B, C, D
    const optionsArray: string[] = [];
    let detectedAnswer: string | null = null;
    let detectionMethod: ParsedQuestionItem['detectionMethod'] = 'MANUAL_REQUIRED';

    // 1. Check if explicit answer was captured (e.g. [Đáp án: A])
    if (qb.explicitAnswer) {
      detectedAnswer = qb.explicitAnswer;
      detectionMethod = 'KEYWORD_SYNTAX';
    }

    // 2. Check styled option (Bold or Underline)
    if (!detectedAnswer) {
      const styledOpts = qb.rawOptions.filter(o => o.isStyled);
      if (styledOpts.length === 1) {
        detectedAnswer = styledOpts[0].letter;
        detectionMethod = /<u>/i.test(styledOpts[0].html) ? 'UNDERLINE_FORMAT' : 'BOLD_FORMAT';
      } else if (styledOpts.length > 1) {
        // Ambiguous: multiple options styled
        detectedAnswer = styledOpts[0].letter;
        detectionMethod = 'BOLD_FORMAT';
        itemWarnings.push(`Phát hiện nhiều đáp án được in đậm (${styledOpts.map(o => o.letter).join(', ')}), chọn tạm ${detectedAnswer}.`);
      }
    }

    // 3. Check answer key map from end of document
    if (!detectedAnswer && answerKeyMap.has(qb.index)) {
      detectedAnswer = answerKeyMap.get(qb.index)!;
      detectionMethod = 'ANSWER_KEY_TABLE';
    }

    // Format options as ["A. ...", "B. ...", "C. ...", "D. ..."]
    const standardLetters = ['A', 'B', 'C', 'D'];
    for (let optIdx = 0; optIdx < Math.max(qb.rawOptions.length, 4); optIdx++) {
      const fallbackLetter = standardLetters[optIdx] || String.fromCharCode(65 + optIdx);
      const existingOpt = qb.rawOptions[optIdx];
      if (existingOpt) {
        // Strip duplicate letter prefix if present in text
        const cleanOptText = existingOpt.text.replace(/^[A-D][\.\:\)]\s*/i, '').trim();
        optionsArray.push(`${existingOpt.letter}. ${cleanOptText}`);
      } else {
        optionsArray.push(`${fallbackLetter}. [Chưa có nội dung]`);
      }
    }

    // Validation checks
    if (!detectedAnswer) {
      detectedAnswer = 'A'; // default fallback for UI radio select
      detectionMethod = 'DEFAULT_FALLBACK';
      itemWarnings.push('Không tìm thấy định dạng in đậm hoặc đáp án đúng. Mặc định chọn A, vui lòng kiểm tra lại.');
    }

    if (qb.rawOptions.length < 4) {
      itemWarnings.push(`Câu hỏi chỉ có ${qb.rawOptions.length}/4 lựa chọn đáp án.`);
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
