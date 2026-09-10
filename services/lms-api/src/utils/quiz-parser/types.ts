export interface ParsedQuestionItem {
  id: string;
  index: number;
  content: string;
  options: string[];
  correct_answer: string | null;
  explanation: string;
  detectionMethod: 'BOLD_FORMAT' | 'UNDERLINE_FORMAT' | 'KEYWORD_SYNTAX' | 'ANSWER_KEY_TABLE' | 'DEFAULT_FALLBACK' | 'MANUAL_REQUIRED';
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
