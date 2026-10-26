import type { QuestionType } from '@khoaluanlms/quiz-domain';

export type ContentBlock =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'image'; url: string; alt?: string }
  | { id: string; type: 'code'; language: string; code: string };

/** Câu hỏi giao cho sinh viên (backend đã bỏ đáp án, giải thích, cấu hình chấm). */
export interface DeliveredQuestion {
  id: string;
  content: string;
  content_blocks?: ContentBlock[] | null;
  type: QuestionType | 'MCQ';
  options: { id: string; text: string; imageUrl?: string }[];
  interaction_config: Record<string, any>;
  points: number;
  order_index: number;
}

/** Câu trả lời gửi lên `PUT /quizzes/attempts/:id/answers` (định dạng theo từng loại câu). */
export type AnswerValue = Record<string, any>;

export type AttemptStatus = 'IN_PROGRESS' | 'AUTO_GRADING' | 'PENDING_MANUAL' | 'COMPLETED' | 'FAILED';

export interface AttemptSummary {
  id: string;
  quiz_id: string;
  status: AttemptStatus;
  started_at: string;
  submitted_at?: string | null;
  score: number | null;
  is_passed: boolean | null;
  tab_switch_count?: number;
}

export interface QuizAvailability {
  canStart: boolean;
  canResume?: boolean;
  code: string;
  message: string;
}

export interface QuizInfo {
  id: string;
  title: string;
  course_id: string | null;
  lesson_id?: string | null;
  time_limit: number;
  pass_percentage: number;
  start_date?: string | null;
  due_date?: string | null;
  max_attempts: number;
  max_tab_switches: number;
  allow_retake?: boolean;
  question_count: number;
  result_access?: { showScore: boolean; showReview: boolean };
  my_attempts: AttemptSummary[];
  my_attempts_count: number;
  availability: QuizAvailability | null;
  /** Câu hỏi của lượt đang làm (để tiếp tục bài dở). */
  questions: DeliveredQuestion[];
}

export interface ReviewDetail {
  questionId: string;
  content: string;
  contentBlocks?: ContentBlock[] | null;
  type: string;
  options: { id: string; text: string; imageUrl?: string }[];
  interactionConfig: Record<string, any>;
  answerPayload: unknown;
  answerKey: unknown;
  correctAnswer: string | null;
  isCorrect: boolean | null;
  explanation: string | null;
  score: number | null;
  maxScore: number;
  feedback?: string | null;
}

export interface GradingStatus {
  attempt: {
    id: string;
    status: AttemptStatus;
    score: number | null;
    provisionalScore: number | null;
    totalCorrect: number | null;
    isPassed: boolean | null;
    gradingError: string | null;
  };
  reviewDetails: ReviewDetail[];
  resultAccess: { showScore: boolean; showReview: boolean };
}

export interface IntegrityResult {
  tab_switch_count: number;
  max_tab_switches: number;
  auto_submitted: boolean;
}
