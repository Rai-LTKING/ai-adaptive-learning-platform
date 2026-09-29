'use client';

import { useParams } from 'next/navigation';
import QuizBuilder from '../../../../../../components/QuizBuilder';

export default function EditQuizPage() {
  const params = useParams<{ id: string; quizId: string }>();
  return <QuizBuilder courseId={params.id} quizId={params.quizId} />;
}
