import QuizBuilder from '../../../../../components/QuizBuilder';

export default function NewQuizPage({ params, searchParams }: { params: { id: string }; searchParams: { draftId?: string; lessonId?: string } }) {
  return <QuizBuilder courseId={params.id} quizId={searchParams.draftId} initialLessonId={searchParams.lessonId} creationMode />;
}
