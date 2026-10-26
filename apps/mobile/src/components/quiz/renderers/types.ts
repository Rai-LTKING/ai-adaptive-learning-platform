import type { AnswerValue, DeliveredQuestion } from '@/types/quiz';

export interface RendererProps {
  question: DeliveredQuestion;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue | undefined) => void;
  disabled?: boolean;
}
