import QuizBuilder from '../../../../../components/QuizBuilder';

export default function NewQuizPage({ params, searchParams }: { params: { id: string }; searchParams: { draftId?: string } }) {
  return <QuizBuilder courseId={params.id} quizId={searchParams.draftId} creationMode />;
}
