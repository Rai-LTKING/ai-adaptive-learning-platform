export interface ParsedQuestionItem {
  id: string;
  index: number;
  content: string;
  options: string[];
  correct_answer: string | null;
  explanation: string;
  detectionMethod: 'BOLD_FORMAT' | 'UNDERLINE_FORMAT' | 'COLOR_FORMAT' | 'HIGHLIGHT_FORMAT' | 'KEYWORD_SYNTAX' | 'ANSWER_KEY_TABLE' | 'DEFAULT_FALLBACK' | 'MANUAL_REQUIRED' | 'MANUAL_CONFIRMED';
  status: 'VALID' | 'WARNING' | 'INVALID';
  warnings: string[];
}

export interface QuizParseResult {
  fileName: string;
  fileType: string;
  totalDetected: number;
  validCount: number;
  warningCount: number;
  questions: ParsedQuestionItem[];
  generalWarnings: string[];
}

export function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/gi, '&');
}

