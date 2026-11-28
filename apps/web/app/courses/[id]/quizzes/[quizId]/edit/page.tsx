'use client';

import AuthGate from '../../../../../../components/AuthGate';
import { useParams } from 'next/navigation';
import QuizBuilder from '../../../../../../components/QuizBuilder';

function EditQuizPage() {
  const params = useParams<{ id: string; quizId: string }>();
  return <QuizBuilder courseId={params.id} quizId={params.quizId} />;
}

/** Chặn theo đăng nhập/vai trò bằng AuthGate dùng chung. */
export default function GuardedEditQuizPage(props: any) {
  return (
    <AuthGate roles={['INSTRUCTOR', 'ADMIN']}>
      <EditQuizPage {...props} />
    </AuthGate>
  );
}
