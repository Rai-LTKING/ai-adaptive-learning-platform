import AdmZip from 'adm-zip';
import mammoth from 'mammoth';
import { ParsedQuestionItem, QuizParseResult, decodeHtmlEntities } from './types';

// Helper to strip XML/HTML tags
function stripXml(str: string): string {
  return str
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

// Extract Answer Key Table from the end of document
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

interface ParsedParagraph {
  text: string;
  isRed: boolean;
  isHighlight: boolean;
  isBold: boolean;
  isUnderline: boolean;
  isNumberedList?: boolean;
  images?: EmbeddedImage[];
}

interface EmbeddedImage {
  id: string;
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

interface RawOptionItem {
  letter: string;
  text: string;
  isRed: boolean;
  isHighlight: boolean;
  isBold: boolean;
  isUnderline: boolean;
}

interface RawQuestionBlock {
  index: number;
  questionLines: string[];
  rawOptions: RawOptionItem[];
  explicitAnswer?: string;
  explanation?: string;
  images: EmbeddedImage[];
}

export async function parseDocxQuiz(buffer: Buffer, fileName: string): Promise<QuizParseResult> {
  let paragraphs: ParsedParagraph[] = [];
  let answerKeyMap = new Map<number, string>();

  // 1. Try direct OpenXML parsing via AdmZip to preserve Font Colors (Red) & Highlights
  try {
    const zip = new AdmZip(buffer);
    const xml = zip.readAsText('word/document.xml');
    const relationshipsXml = zip.readAsText('word/_rels/document.xml.rels');
    const mediaByRelationship = new Map<string, EmbeddedImage>();
    const relationshipRegex = /<Relationship\b([^>]+)\/?\s*>/gi;
    let relationshipMatch: RegExpExecArray | null;
    while ((relationshipMatch = relationshipRegex.exec(relationshipsXml)) !== null) {
      const attributes = relationshipMatch[1];
      const id = attributes.match(/\bId="([^"]+)"/i)?.[1];
      const target = attributes.match(/\bTarget="([^"]+)"/i)?.[1];
      if (!id || !target || !/media\//i.test(target)) continue;
      const normalizedTarget = target.replace(/^\.\.\//, '').replace(/\\/g, '/');
      const entryPath = normalizedTarget.startsWith('word/') ? normalizedTarget : `word/${normalizedTarget}`;
      const entry = zip.getEntry(entryPath);
      if (!entry) continue;
      const extension = entry.entryName.split('.').pop()?.toLowerCase() || 'png';
      const mimeType = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg'
        : extension === 'gif' ? 'image/gif'
        : extension === 'webp' ? 'image/webp'
        : extension === 'svg' ? 'image/svg+xml'
        : 'image/png';
      mediaByRelationship.set(id, {
        id,
        fileName: entry.entryName.split('/').pop() || `${id}.${extension}`,
        mimeType,
        dataBase64: entry.getData().toString('base64'),
      });
    }

    if (xml && xml.length > 0) {
      answerKeyMap = extractAnswerKeyMap(stripXml(xml));

      const pRegex = /<w:p(?:\s+[^>]*)?>([\s\S]*?)<\/w:p>/g;
      let pMatch: RegExpExecArray | null;

      while ((pMatch = pRegex.exec(xml)) !== null) {
        const pContent = pMatch[1];
        const numMatch = pContent.match(/<w:numPr>[\s\S]*?<w:numId\s+w:val="(\d+)"/i);
        const isNumberedList = !!(numMatch && numMatch[1] !== '0');
        const rRegex = /<w:r(?:\s+[^>]*)?>([\s\S]*?)<\/w:r>/g;
        let rMatch: RegExpExecArray | null;
        let pText = '';
        let isRed = false;
        let isHighlight = false;
        let isBold = false;
        let isUnderline = false;
        const images = [...pContent.matchAll(/<a:blip\b[^>]*r:embed="([^"]+)"[^>]*\/?\s*>/gi)]
          .map((match) => mediaByRelationship.get(match[1]))
          .filter((image): image is EmbeddedImage => Boolean(image));

        while ((rMatch = rRegex.exec(pContent)) !== null) {
          const rContent = rMatch[1];
          const tMatch = rContent.match(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/);
          if (tMatch) {
            pText += tMatch[1];

            // Check non-default font colors (red, green, dark red, etc. used for answers)
            const cMatch = rContent.match(/<w:color[^>]*w:val="([^"]+)"/i);
            if (cMatch) {
              const val = cMatch[1].toLowerCase();
              if (
                val === 'ff0000' ||
                val === 'c00000' ||
                val.startsWith('ff') ||
                val === 'red' ||
                val === '6aa84f' ||
                val === '00b050' ||
                (val !== '000000' && val !== 'auto' && !val.startsWith('3435') && !val.startsWith('001a') && !val.startsWith('2f64'))
              ) {
                isRed = true;
              }
            }

            // Check text highlight (yellow, cyan, red, green, etc.)
            const hMatch = rContent.match(/<w:highlight[^>]*w:val="([^"]+)"/i);
            if (hMatch && hMatch[1].toLowerCase() !== 'none') {
              isHighlight = true;
            }

            // Check bold & underline
            if (/<w:b(?:\s+[^>]*)?\/>|<w:b[ >]/i.test(rContent)) isBold = true;
            if (/<w:u[^>]*w:val="(?:single|words|thick|double)"/i.test(rContent)) isUnderline = true;
          }
        }

        pText = pText.trim();
        if (pText) {
          paragraphs.push({ text: pText, isRed, isHighlight, isBold, isUnderline, isNumberedList, images });
        } else if (images.length) {
          paragraphs.push({ text: '', isRed, isHighlight, isBold, isUnderline, isNumberedList, images });
        }
      }
    }
  } catch (zipErr) {
    console.warn('AdmZip parse failed, falling back to mammoth...', zipErr);
  }

  // 2. Fallback to mammoth if direct XML yielded no paragraphs
  if (paragraphs.length === 0) {
    const mammothRes = await mammoth.convertToHtml({ buffer }, {
      styleMap: ["u => u", "b => strong", "i => em", "strike => s"]
    });
    const html = mammothRes.value || '';
    const rawBlocks = html
      .split(/<\/(?:p|div|li|tr)>/i)
      .map(b => b.replace(/^<(?:p|div|li|tr)[^>]*>/i, '').trim())
      .filter(Boolean);

    answerKeyMap = extractAnswerKeyMap(stripXml(html));

    for (const block of rawBlocks) {
      const text = stripXml(block);
      if (text) {
        paragraphs.push({
          text,
          isRed: false,
          isHighlight: false,
          isBold: /<(?:strong|b)[\s>]/i.test(block),
          isUnderline: /<u[\s>]/i.test(block)
        });
      }
    }
  }

  if (paragraphs.length === 0) {
    return {
      fileName,
      fileType: 'DOCX',
      totalDetected: 0,
      validCount: 0,
      warningCount: 0,
      questions: [],
      generalWarnings: ['Tệp Word không chứa nội dung văn bản.']
    };
  }

  // Split paragraphs where "Select one:" is glued to the end of a question sentence
  const cleanParas: ParsedParagraph[] = [];
  for (const p of paragraphs) {
    const splitMatch = p.text.match(/^(.*?)[\s\.\:]+\s*(select\s+one(?:\s+or\s+more)?[\:\.]?)$/i);
    if (splitMatch && splitMatch[1].trim().length > 10) {
      cleanParas.push({ ...p, text: splitMatch[1].trim() });
      cleanParas.push({ ...p, text: splitMatch[2].trim(), isRed: false, isHighlight: false });
    } else {
      cleanParas.push(p);
    }
  }

  const isPrompt = (t: string) =>
    /^(?:select\s+one(?:\s+or\s+more)?|chọn\s+(?:một\s+)?đáp\s+án|choose\s+the\s+correct\s+answer)[\:\.]?$/i.test(t.trim());

  const isDocHeader = (t: string) =>
    /^(?:bộ\s*câu\s*hỏi|đề\s*thi|đề\s*kiểm\s*tra|trường\s*đại\s*học|khoa\s*cntt|môn\s*học|học\s*phần|thời\s*gian\s*làm\s*bài)\b/i.test(t.trim());

  const questionBlocks: RawQuestionBlock[] = [];
  let pendingQuestion: string | null = null;
  let currentOptions: RawOptionItem[] = [];
  let explicitAns: string | undefined = undefined;
  let currentExplanation: string | undefined = undefined;
  let currentImages: EmbeddedImage[] = [];

  function commitQuestion() {
    if (!pendingQuestion && currentOptions.length === 0) return;

    let content = (pendingQuestion || '').trim();
    if (questionBlocks.length === 0 && isDocHeader(content)) {
      content = '';
    }

    if (content && currentOptions.length >= 2) {
      questionBlocks.push({
        index: questionBlocks.length + 1,
        questionLines: [content],
        rawOptions: [...currentOptions],
        explicitAnswer: explicitAns,
        explanation: currentExplanation,
        images: [...currentImages]
      });
    }

    pendingQuestion = null;
    currentOptions = [];
    explicitAns = undefined;
    currentExplanation = undefined;
    currentImages = [];
  }

  for (let i = 0; i < cleanParas.length; i++) {
    const p = cleanParas[i];
    const text = p.text;
    if (p.images?.length) currentImages.push(...p.images);

    // Check Answer Key section header at end of document
    if (/^(?:bảng\s*đáp\s*án|đáp\s*án\s*tham\s*khảo|answer\s*key)\b/i.test(text)) {
      commitQuestion();
      break;
    }

    // Check explicit answer line: e.g. "Answer: 20", "Answer: None of the above", "Đáp án: A"
    const ansMatch = text.match(/^(?:answer|đáp\s*án|key)\s*[\:\=]\s*(.*)$/i);
    if (ansMatch) {
      const val = ansMatch[1].trim();
      if (/^[A-D]$/i.test(val)) {
        explicitAns = val.toUpperCase();
      } else {
        for (const opt of currentOptions) {
          if (opt.text.toLowerCase().includes(val.toLowerCase()) || val.toLowerCase().includes(opt.text.toLowerCase())) {
            explicitAns = opt.letter;
            break;
          }
        }
        if (!explicitAns) explicitAns = 'A';
      }
      continue;
    }

    // Check explanation line
    const expMatch = text.match(/^(?:giải\s*thích|lời\s*giải|hướng\s*dẫn\s*giải)\s*[\:\-]\s*(.*)$/i);
    if (expMatch) {
      currentExplanation = expMatch[1];
      continue;
    }

    // If next paragraph is "Select one:", current paragraph is definitely the question statement!
    if (i + 1 < cleanParas.length && isPrompt(cleanParas[i + 1].text)) {
      commitQuestion();
      pendingQuestion = text;
      continue;
    }

    // Ignore prompt lines
    if (isPrompt(text)) {
      continue;
    }

    // Lookahead: If current paragraph is followed by "B." or "b.", then current paragraph IS Option A
    // (even if Word list numbering omitted the "A." prefix from text)
    const nextIsOptionB = i + 1 < cleanParas.length && /^[B|b][\.\:\)]\s*/.test(cleanParas[i + 1].text.trim());
    if (nextIsOptionB && currentOptions.length === 0 && pendingQuestion && !/^([A-D])[\.\:\)]/i.test(text)) {
      currentOptions.push({
        letter: 'A',
        text: text.trim(),
        isRed: p.isRed,
        isHighlight: p.isHighlight,
        isBold: p.isBold,
        isUnderline: p.isUnderline
      });
      continue;
    }

    // Check single lettered option: e.g. "A. Text", "a) Text", or isolated "a."
    const letterOptMatch = text.match(/^([A-D])[\.\:\)]\s*(.*)$/i);
    if (letterOptMatch) {
      const letter = letterOptMatch[1].toUpperCase();
      let optText = letterOptMatch[2].trim();
      let isOptRed = p.isRed;
      let isOptHl = p.isHighlight;
      let isOptBold = p.isBold;
      let isOptU = p.isUnderline;

      // If this is option 'A' and we already accumulated options from previous question, commit!
      if (letter === 'A' && currentOptions.length >= 2) {
        commitQuestion();
      }

      // If isolated "a.", look ahead to next paragraph for option content
      if (!optText && i + 1 < cleanParas.length) {
        const nextP = cleanParas[i + 1];
        if (!/^[A-D][\.\:\)]/i.test(nextP.text) && !isPrompt(nextP.text) && !/^answer[\:\=]/i.test(nextP.text)) {
          optText = nextP.text;
          if (nextP.isRed) isOptRed = true;
          if (nextP.isHighlight) isOptHl = true;
          if (nextP.isBold) isOptBold = true;
          if (nextP.isUnderline) isOptU = true;
          i++;
        }
      }

      currentOptions.push({
        letter,
        text: optText,
        isRed: isOptRed,
        isHighlight: isOptHl,
        isBold: isOptBold,
        isUnderline: isOptU
      });

      // Once 4 options are reached, auto-commit if next line is not a 5th option
      if (currentOptions.length === 4) {
        commitQuestion();
      }
      continue;
    }

    // Check unlettered or numbered-list option (e.g. Word lists where bullets A/B/C/D are in XML numbering)
    const prevWasPrompt = i > 0 && isPrompt(cleanParas[i - 1].text);
    const prevWasOption = currentOptions.length > 0;
    const isQuestionEnding = text.endsWith('?') || text.endsWith(':') || /^(?:câu|question|q)?\s*\d+[\.\:\)]/i.test(text);

    if ((p.isNumberedList || prevWasPrompt || prevWasOption) && currentOptions.length < 4 && !isQuestionEnding) {
      const letters = ['A', 'B', 'C', 'D'];
      const nextLetter = letters[currentOptions.length];
      currentOptions.push({
        letter: nextLetter,
        text: text.replace(/^[A-D][\.\:\)]\s*/i, '').trim(),
        isRed: p.isRed,
        isHighlight: p.isHighlight,
        isBold: p.isBold,
        isUnderline: p.isUnderline
      });

      if (currentOptions.length === 4) {
        commitQuestion();
      }
      continue;
    }

    // Check numbered question starter: "1. Text", "Câu 1: Text", "Question 1:"
    const qNumberMatch = text.match(/^(?:câu|question|q)?\s*(\d+)[\.\:\)\/]?\s*(.*)$/i);
    const hasExplicitQWord = /^(?:câu|question|q)\b/i.test(text);
    const hasDotAfterNumber = /^\d+[\.\:\)]/.test(text);

    if (hasExplicitQWord || hasDotAfterNumber || (qNumberMatch && currentOptions.length >= 2)) {
      commitQuestion();
      pendingQuestion = qNumberMatch ? (qNumberMatch[2] || text) : text;
      continue;
    }

    // If options >= 2 and another regular line appears, start next question
    if (currentOptions.length >= 2) {
      commitQuestion();
      pendingQuestion = text;
      continue;
    }

    // Accumulate question statement
    if (!pendingQuestion) {
      pendingQuestion = text;
    } else {
      pendingQuestion += '\n' + text;
    }
  }

  commitQuestion();

  // Convert raw blocks to final ParsedQuestionItem format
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

    // 1. Explicit answer tag (e.g. Answer: X or [Đáp án: A])
    if (qb.explicitAnswer) {
      detectedAnswer = qb.explicitAnswer;
      detectionMethod = 'KEYWORD_SYNTAX';
    }

    // 2. Red color or Highlight (Highest confidence from Word markup)
    if (!detectedAnswer) {
      const redOpts = qb.rawOptions.filter(o => o.isRed || o.isHighlight);
      if (redOpts.length >= 1) {
        detectedAnswer = redOpts[0].letter;
        detectionMethod = redOpts[0].isRed ? 'COLOR_FORMAT' as any : 'HIGHLIGHT_FORMAT' as any;
      }
    }

    // 3. Bold format (only if not all options are bold)
    if (!detectedAnswer) {
      const boldOpts = qb.rawOptions.filter(o => o.isBold);
      if (boldOpts.length === 1 && boldOpts.length < qb.rawOptions.length) {
        detectedAnswer = boldOpts[0].letter;
        detectionMethod = 'BOLD_FORMAT';
      }
    }

    // 4. Underline format
    if (!detectedAnswer) {
      const uOpts = qb.rawOptions.filter(o => o.isUnderline);
      if (uOpts.length === 1) {
        detectedAnswer = uOpts[0].letter;
        detectionMethod = 'UNDERLINE_FORMAT';
      }
    }

    // 5. Answer key table from document end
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

    if (qb.rawOptions.length < 2) {
      itemWarnings.push(`Câu hỏi có ít hơn 2 phương án lựa chọn.`);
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
      ,
      content_blocks: [
        { id: `text-${qIndex}`, type: 'text', text: decodeHtmlEntities(fullQuestionText) },
        ...qb.images.map((image) => ({ id: image.id, type: 'image', url: `data:${image.mimeType};base64,${image.dataBase64}`, alt: image.fileName })),
      ],
      embedded_images: qb.images
    });
  }

  return {
    fileName,
    fileType: 'DOCX',
    totalDetected: finalQuestions.length,
    validCount,
    warningCount,
    questions: finalQuestions,
    generalWarnings: []
  };
}
