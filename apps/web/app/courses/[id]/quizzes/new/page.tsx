'use client';

import { useParams } from 'next/navigation';
import QuizBuilder from '../../../../../components/QuizBuilder';

export default function NewQuizPage() {
  const params = useParams<{ id: string }>();
  return <QuizBuilder courseId={params.id} />;
}
