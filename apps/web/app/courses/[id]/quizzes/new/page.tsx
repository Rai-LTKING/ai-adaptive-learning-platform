import QuizBuilder from '../../../../../components/QuizBuilder';
import AuthGate from '../../../../../components/AuthGate';

export default function NewQuizPage({ params, searchParams }: { params: { id: string }; searchParams: { draftId?: string; lessonId?: string } }) {
  return (
    <AuthGate roles={['INSTRUCTOR', 'ADMIN']}>
      <QuizBuilder courseId={params.id} quizId={searchParams.draftId} initialLessonId={searchParams.lessonId} creationMode />
    </AuthGate>
  );
}
